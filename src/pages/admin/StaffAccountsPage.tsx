import { useEffect, useState } from "react";
import type * as React from "react";
import { Alert, Avatar, Badge, Breadcrumb, Button, EmptyState, Field, LoadingState, Modal, SelectField, Status, Toast } from "../../design-system";
import { getStoredUser } from "../../services/session";
import { staffService, type StaffRole } from "../../services/staff.service";
import { userService } from "../../services/user.service";
import type { DepartmentDto, UserDto } from "../../types/api";

const roleLabels: Record<StaffRole, string> = { LIBRARIAN: "Thủ thư", ADMIN: "Quản trị viên" };
const statusLabels: Record<string, string> = { ACTIVE: "Đang hoạt động", LOCKED: "Đã khóa" };
const emptyDraft = { userCode: "", fullName: "", email: "", phone: "", departmentId: "", role: "LIBRARIAN" as StaffRole, password: "" };

type Action =
  | { kind: "create" }
  | { kind: "role"; user: UserDto }
  | { kind: "password"; user: UserDto }
  | { kind: "status"; user: UserDto };

const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export default function StaffAccountsPage() {
  const me = getStoredUser()?.id;
  const [accounts, setAccounts] = useState<UserDto[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [action, setAction] = useState<Action | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [role, setRole] = useState<StaffRole>("LIBRARIAN");
  const [password, setPassword] = useState("");
  const [lockReason, setLockReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    setLoadError("");
    staffService.list()
      .then((items) => { if (active) setAccounts(items); })
      .catch((error: unknown) => { if (active) setLoadError(messageOf(error, "Không tải được danh sách tài khoản.")); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    userService.getDepartments().then(setDepartments).catch(() => setDepartments([]));
  }, []);

  const open = (next: Action) => {
    setActionError("");
    setDraft(emptyDraft);
    setPassword("");
    setLockReason("");
    if (next.kind === "role") setRole(next.user.role === "ADMIN" ? "LIBRARIAN" : "ADMIN");
    setAction(next);
  };
  const close = () => { if (!saving) setAction(null); };
  const replace = (user: UserDto) => setAccounts((items) => (items ?? []).map((item) => (item.id === user.id ? user : item)));

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!action || saving) return;
    setSaving(true);
    setActionError("");
    try {
      if (action.kind === "create") {
        const department = Number(draft.departmentId);
        const created = await staffService.create({
          userCode: draft.userCode.trim(),
          fullName: draft.fullName.trim(),
          email: draft.email.trim(),
          phone: draft.phone.trim() || undefined,
          departmentId: Number.isSafeInteger(department) && department > 0 ? department : undefined,
          role: draft.role,
          password: draft.password,
        });
        setAccounts((items) => [...(items ?? []), created]);
        setNotice(`Đã tạo tài khoản ${created.userCode}.`);
      } else if (action.kind === "role") {
        replace(await staffService.changeRole(action.user.id, role));
        setNotice(`Đã đổi vai trò của ${action.user.fullName} thành ${roleLabels[role]}. Quyền mới có hiệu lực khi người này đăng nhập lại.`);
      } else if (action.kind === "password") {
        await staffService.resetPassword(action.user.id, password);
        setNotice(`Đã đặt lại mật khẩu cho ${action.user.fullName}.`);
      } else {
        const lock = action.user.status !== "LOCKED";
        await userService.updateUserStatus(action.user.id, { status: lock ? "LOCKED" : "ACTIVE", reason: lock ? lockReason.trim() || undefined : undefined });
        replace({ ...action.user, status: lock ? "LOCKED" : "ACTIVE", lockReason: lock ? lockReason.trim() || undefined : undefined });
        setNotice(lock ? `Đã khóa tài khoản ${action.user.userCode}.` : `Đã mở khóa tài khoản ${action.user.userCode}.`);
      }
      setAction(null);
      window.setTimeout(() => setNotice(""), 4000);
    } catch (error) {
      setActionError(messageOf(error, "Không thực hiện được thao tác."));
    } finally {
      setSaving(false);
    }
  };

  const passwordInvalid = password.length < 8 || password.length > 72;
  const createInvalid = !draft.userCode.trim() || !draft.fullName.trim() || !/^\S+@\S+\.\S+$/.test(draft.email.trim())
    || draft.password.length < 8 || draft.password.length > 72;

  return (
    <div className="reader-management-page">
      <div className="reader-management-heading">
        <div>
          <Breadcrumb items={["Không gian quản trị", "Tài khoản nhân viên"]} />
          <h1>Tài khoản nhân viên</h1>
          <p>Tạo tài khoản thủ thư, quản trị viên; phân quyền, đặt lại mật khẩu và khóa tài khoản.</p>
        </div>
        <Button icon="plus" onClick={() => open({ kind: "create" })}>Thêm tài khoản</Button>
      </div>

      <section className="reader-table-panel">
        <div className="reader-table-heading"><h2>Danh sách nhân viên</h2>{accounts && <p>{accounts.length.toLocaleString("vi-VN")} tài khoản</p>}</div>
        {loadError ? (
          <EmptyState tone="error" title="Không tải được danh sách tài khoản" description={loadError}
            action={<Button onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>} />
        ) : !accounts ? (
          <LoadingState variant="table" count={5} title="Đang tải danh sách tài khoản…" />
        ) : !accounts.length ? (
          <EmptyState icon="users" title="Chưa có tài khoản nhân viên" description="Thêm tài khoản thủ thư hoặc quản trị viên đầu tiên." />
        ) : (
          <div className="reader-management-table-wrap">
            <table className="reader-management-table">
              <thead><tr><th>Mã nhân viên</th><th>Họ tên</th><th>Vai trò</th><th>Đơn vị</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
              <tbody>{accounts.map((user) => {
                const self = user.id === me;
                return <tr key={user.id}>
                  <td><code>{user.userCode}</code></td>
                  <td><div className="managed-reader-cell"><Avatar name={user.fullName} /><div><strong>{user.fullName}{self && " (bạn)"}</strong><small>{user.email}</small></div></div></td>
                  <td><Badge tone={user.role === "ADMIN" ? "info" : "brand"}>{roleLabels[user.role as StaffRole] ?? user.role}</Badge></td>
                  <td>{user.departmentName || "—"}</td>
                  <td><Status tone={user.status === "ACTIVE" ? "success" : user.status === "LOCKED" ? "error" : "warning"}>{statusLabels[user.status] ?? user.status}</Status></td>
                  <td>
                    <div className="managed-reader-actions">
                      <Button variant="secondary" size="sm" disabled={self} title={self ? "Không thể tự đổi vai trò của mình" : undefined} onClick={() => open({ kind: "role", user })}>Đổi vai trò</Button>
                      <Button variant="ghost" size="sm" onClick={() => open({ kind: "password", user })}>Đặt lại mật khẩu</Button>
                      <Button variant="ghost" size="sm" disabled={self} title={self ? "Không thể tự khóa tài khoản của mình" : undefined} onClick={() => open({ kind: "status", user })}>{user.status === "LOCKED" ? "Mở khóa" : "Khóa"}</Button>
                    </div>
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={action?.kind === "create"} onClose={close} title="Thêm tài khoản nhân viên" eyebrow="TÀI KHOẢN NHÂN VIÊN">
        <form className="dialog-stack" onSubmit={submit} noValidate>
          {actionError && <Alert tone="error">{actionError}</Alert>}
          <fieldset disabled={saving} className="staff-account-form">
            <Field label="Mã nhân viên" required value={draft.userCode} onChange={(event) => setDraft({ ...draft, userCode: event.target.value })} />
            <Field label="Họ và tên" required value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })} />
            <Field label="Email" type="email" required value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
            <Field label="Số điện thoại" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
            <SelectField label="Đơn vị công tác" value={draft.departmentId} onChange={(event) => setDraft({ ...draft, departmentId: event.target.value })}>
              <option value="">Không chọn</option>
              {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectField>
            <SelectField label="Vai trò" value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value as StaffRole })}>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </SelectField>
            <Field label="Mật khẩu ban đầu" type="password" required autoComplete="new-password" hint="8–72 ký tự. Gửi riêng cho nhân viên và yêu cầu đổi sau khi đăng nhập."
              value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} />
          </fieldset>
          <div className="modal-actions">
            <Button type="button" variant="ghost" disabled={saving} onClick={close}>Hủy</Button>
            <Button type="submit" loading={saving} disabled={createInvalid}>Tạo tài khoản</Button>
          </div>
        </form>
      </Modal>

      <Modal open={action?.kind === "role"} onClose={close} title="Đổi vai trò" eyebrow="PHÂN QUYỀN">
        {action?.kind === "role" && <form className="dialog-stack" onSubmit={submit}>
          <p className="dialog-subject"><strong>{action.user.fullName}</strong> · {action.user.userCode} · hiện là {roleLabels[action.user.role as StaffRole] ?? action.user.role}</p>
          {actionError && <Alert tone="error">{actionError}</Alert>}
          <SelectField label="Vai trò mới" disabled={saving} value={role} onChange={(event) => setRole(event.target.value as StaffRole)}>
            {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <p className="form-note">Quyền mới có hiệu lực khi người này đăng nhập lại.</p>
          <div className="modal-actions">
            <Button type="button" variant="ghost" disabled={saving} onClick={close}>Hủy</Button>
            <Button type="submit" loading={saving} disabled={role === action.user.role}>Lưu vai trò</Button>
          </div>
        </form>}
      </Modal>

      <Modal open={action?.kind === "password"} onClose={close} title="Đặt lại mật khẩu" eyebrow="BẢO MẬT">
        {action?.kind === "password" && <form className="dialog-stack" onSubmit={submit}>
          <p className="dialog-subject"><strong>{action.user.fullName}</strong> · {action.user.userCode}</p>
          {actionError && <Alert tone="error">{actionError}</Alert>}
          <Field label="Mật khẩu mới" type="password" autoComplete="new-password" disabled={saving} value={password}
            hint="8–72 ký tự." onChange={(event) => setPassword(event.target.value)} />
          <div className="modal-actions">
            <Button type="button" variant="ghost" disabled={saving} onClick={close}>Hủy</Button>
            <Button type="submit" loading={saving} disabled={passwordInvalid}>Đặt lại mật khẩu</Button>
          </div>
        </form>}
      </Modal>

      <Modal open={action?.kind === "status"} onClose={close} title={action?.kind === "status" && action.user.status === "LOCKED" ? "Mở khóa tài khoản" : "Khóa tài khoản"}>
        {action?.kind === "status" && <div className="dialog-stack">
          <p className="dialog-subject"><strong>{action.user.fullName}</strong> · {action.user.userCode}</p>
          {action.user.status === "LOCKED" && action.user.lockReason && <Alert tone="info">Lý do khóa: {action.user.lockReason}</Alert>}
          {actionError && <Alert tone="error">{actionError}</Alert>}
          {action.user.status !== "LOCKED" && <Field label="Lý do khóa" disabled={saving} value={lockReason} onChange={(event) => setLockReason(event.target.value)} />}
          <div className="modal-actions">
            <Button variant="ghost" disabled={saving} onClick={close}>Hủy</Button>
            <Button variant={action.user.status === "LOCKED" ? "primary" : "danger"} loading={saving} onClick={() => submit()}>{action.user.status === "LOCKED" ? "Mở khóa" : "Khóa tài khoản"}</Button>
          </div>
        </div>}
      </Modal>

      {notice && <div className="toast-position"><Toast title="Thành công" onClose={() => setNotice("")}>{notice}</Toast></div>}
    </div>
  );
}

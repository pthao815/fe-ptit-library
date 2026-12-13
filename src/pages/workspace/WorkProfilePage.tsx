import { useEffect, useState } from "react";
import type * as React from "react";
import { Alert, Avatar, Badge, Breadcrumb, Button, EmptyState, Field, Icon, LoadingState, Status, Toast } from "../../design-system";
import { getAccessToken, getStoredUser } from "../../services/session";
import { userService } from "../../services/user.service";
import type { UserProfileResponse } from "../../types/api";

const roleInfo = {
  staff: {
    title: "Thủ thư",
    roleDescription: "Thực hiện nghiệp vụ tài liệu, lưu thông và hỗ trợ bạn đọc theo phạm vi được phân công.",
  },
  admin: {
    title: "Quản trị viên",
    roleDescription: "Quản lý cấu hình hệ thống, tài khoản nhân viên và quyền truy cập.",
  },
};

function ChangePasswordForm() {
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const mismatch = form.confirm.length > 0 && form.next !== form.confirm;
  const invalid = !form.current || form.next.length < 8 || form.next.length > 72 || form.next !== form.confirm;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (invalid || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      await userService.changeOwnPassword(form.current, form.next);
      setForm({ current: "", next: "", confirm: "" });
      setMessage({ tone: "success", text: "Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới." });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error && error.message ? error.message : "Không đổi được mật khẩu." });
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="change-password-form" onSubmit={submit} noValidate>
      <Field label="Mật khẩu hiện tại" type="password" autoComplete="current-password" disabled={saving}
        value={form.current} onChange={(event) => setForm({ ...form, current: event.target.value })} />
      <Field label="Mật khẩu mới" type="password" autoComplete="new-password" disabled={saving} hint="8–72 ký tự."
        value={form.next} onChange={(event) => setForm({ ...form, next: event.target.value })} />
      <Field label="Nhập lại mật khẩu mới" type="password" autoComplete="new-password" disabled={saving}
        error={mismatch ? "Mật khẩu nhập lại không khớp." : undefined}
        value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} />
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Button type="submit" size="sm" loading={saving} disabled={invalid}>Đổi mật khẩu</Button>
    </form>
  );
}

export default function WorkProfilePage({ role }: { role: "staff" | "admin" }) {
  const data = roleInfo[role];
  const [profile, setProfile] = useState<UserProfileResponse | null>(() => {
    const cached = getStoredUser();
    if (!cached) return null;
    return {
      id: cached.id,
      fullName: cached.fullName,
      userCode: cached.userCode,
      email: cached.email,
      phone: cached.phone,
      address: cached.address,
      role: String(cached.role),
      userType: String(cached.userType),
      departmentId: cached.departmentId,
      departmentName: cached.departmentName,
      enrollmentYear: cached.enrollmentYear,
      status: cached.status,
      cardExpiry: cached.cardExpiry,
      debt: cached.debt,
    };
  });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contact, setContact] = useState({
    phone: profile?.phone ?? "",
    address: profile?.address ?? "",
  });
  const [draft, setDraft] = useState(contact);
  const [errors, setErrors] = useState<{ phone?: string; address?: string }>({});
  const [toast, setToast] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [revision, setRevision] = useState(0);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const isAdmin = role === "admin";

  useEffect(() => {
    if (!getAccessToken()) return;
    let active = true;
    setLoadingProfile(true);
    setLoadError("");
    userService
      .getProfile()
      .then((res) => {
        if (!active) return;
        setProfile(res);
        const nextContact = {
          phone: res.phone ?? "",
          address: res.address ?? "",
        };
        setContact(nextContact);
        setDraft(nextContact);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Không tải được hồ sơ.");
      }).finally(() => { if (active) setLoadingProfile(false); });
    return () => {
      active = false;
    };
  }, [revision]);

  const displayName = profile?.fullName || "—";
  const displayEmployeeId = profile?.userCode || "—";
  const displayDepartment = profile?.departmentName || "—";
  const displayEmail = profile?.email || "—";

  const startEditing = () => {
    setDraft(contact);
    setErrors({});
    setEditing(true);
  };
  const cancelEditing = () => {
    setDraft(contact);
    setErrors({});
    setEditing(false);
  };
  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaveError("");
    setToast(false);
    const nextErrors = {
      phone: draft.phone.trim() ? undefined : "Vui lòng nhập số điện thoại.",
      address: !isAdmin && !draft.address.trim() ? "Vui lòng nhập địa chỉ." : undefined,
    };
    setErrors(nextErrors);
    if (nextErrors.phone || nextErrors.address) return;

    setSaving(true);
    try {
      if (!getAccessToken()) throw new Error("Phiên đăng nhập đã hết hạn.");
      const updated = await userService.updateProfile({
          phone: draft.phone.trim(),
          address: isAdmin ? undefined : draft.address.trim(),
        });
      setProfile(updated);
      setContact({ phone: updated.phone ?? "", address: updated.address ?? "" });
      setEditing(false);
      setToast(true);
      window.setTimeout(() => setToast(false), 3000);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Không lưu được hồ sơ.");
    } finally {
      setSaving(false);
    }
  };

  if (loadingProfile) {
    return (
      <div className="work-profile-page">
        <LoadingState variant="detail" surface="card" title="Đang tải hồ sơ làm việc…" />
      </div>
    );
  }
  if (loadError || !profile) {
    return (
      <div className="work-profile-page">
        <EmptyState
          surface="card"
          size="lg"
          tone="error"
          title="Không tải được hồ sơ làm việc"
          description={loadError || "Không tìm thấy thông tin hồ sơ."}
          action={<Button onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>}
        />
      </div>
    );
  }

  return (
    <div className="work-profile-page">
      <Breadcrumb items={["Trang chủ", "Thông tin cá nhân"]} />
      <div className="work-profile-heading">
        <div><p className="eyebrow">{isAdmin ? "HỒ SƠ QUẢN TRỊ" : "HỒ SƠ NHÂN VIÊN"}</p><h1>Thông tin cá nhân</h1><p>Quản lý thông tin cá nhân và tài khoản làm việc của bạn.</p></div>
        <Badge tone={isAdmin ? "info" : "brand"}>{isAdmin ? "QUẢN TRỊ VIÊN HỆ THỐNG" : "NHÂN VIÊN THƯ VIỆN"}</Badge>
      </div>

      <section className="profile-summary-card work-profile-summary">
        <Avatar name={displayName} size="lg" />
        <div className="profile-summary-identity"><h2>{displayName}</h2><p>Mã nhân viên <strong>{displayEmployeeId}</strong></p></div>
        <div className="profile-summary-meta"><span><small>Chức vụ</small><strong>{data.title}</strong></span><span><small>Đơn vị công tác</small><strong>{displayDepartment}</strong></span></div>
        <Badge tone="success"><Status tone={profile.status === "ACTIVE" ? "success" : "neutral"}>{profile.status === "ACTIVE" ? "Đang hoạt động" : profile.status || "—"}</Status></Badge>
      </section>

      <div className="work-profile-layout">
        <div className="profile-main-column">
          <section className="profile-card">
            <header className="profile-card-heading">
              <div><span><Icon name="users" size={18} /></span><div><h2>Thông tin cá nhân</h2><p>Thông tin nhân sự và liên hệ trong hệ thống.</p></div></div>
              {!editing && <Button variant="secondary" size="sm" onClick={startEditing}>Chỉnh sửa thông tin</Button>}
            </header>
            {(errors.phone || errors.address) && <div className="profile-form-alert"><Icon name="error" size={17} />Vui lòng kiểm tra lại thông tin đã nhập.</div>}
            <form className="profile-form" onSubmit={saveProfile}>
              {saveError && <Alert tone="error">{saveError}</Alert>}
              <div className="profile-fields-grid">
                <Field label="Họ và tên" value={displayName} readOnly hint="Thông tin này do hệ thống quản lý và không thể chỉnh sửa tại đây." />
                <Field label="Mã nhân viên" value={displayEmployeeId} readOnly />
                <Field label="Chức vụ" value={data.title} readOnly />
                <Field label="Đơn vị công tác" value={displayDepartment} readOnly />
                <Field label="Email công việc" value={displayEmail} readOnly />
                <Field label="Số điện thoại" value={editing ? draft.phone : contact.phone} readOnly={!editing} onChange={(event) => { setDraft((current) => ({ ...current, phone: event.target.value })); setErrors((current) => ({ ...current, phone: undefined })); }} error={errors.phone} />
                {!isAdmin && <Field label="Địa chỉ" value={editing ? draft.address : contact.address} readOnly={!editing} onChange={(event) => { setDraft((current) => ({ ...current, address: event.target.value })); setErrors((current) => ({ ...current, address: undefined })); }} error={errors.address} />}
                <Field label="Ngày bắt đầu công tác" value="—" readOnly />
              </div>
              <p className="profile-permission-note"><Icon name="info" size={14} />Vai trò, mã nhân viên và đơn vị công tác do hệ thống quản lý. Bạn không thể tự thay đổi quyền truy cập tại đây.</p>
              {editing && <div className="profile-form-actions"><Button variant="ghost" type="button" onClick={cancelEditing}>Hủy</Button><Button type="submit" loading={saving}>Lưu thay đổi</Button></div>}
            </form>
          </section>

          <section className="profile-card">
            <header className="profile-card-heading"><div><span><Icon name="settings" size={18} /></span><div><h2>Bảo mật và đăng nhập</h2><p>Thông tin xác thực của tài khoản làm việc.</p></div></div></header>
            <dl className="profile-login-details">
              <div><dt>Phương thức đăng nhập</dt><dd><Badge tone={isAdmin ? "info" : "brand"}>{"Tài khoản thư viện"}</Badge></dd></div>
              <div><dt>Email liên kết</dt><dd>{displayEmail}</dd></div>
              {!isAdmin && <div><dt>Mật khẩu</dt><dd><span className="masked-password" aria-label="Mật khẩu đã được ẩn">••••••••••••</span></dd></div>}
            </dl>
            <ChangePasswordForm />
          </section>
        </div>

        <aside className="profile-side-column">
          <section className="profile-card work-account-card">
            <header className="profile-card-heading"><div><span><Icon name="library" size={18} /></span><div><h2>{isAdmin ? "Thông tin tài khoản quản trị" : "Thông tin tài khoản"}</h2><p>Định danh và vai trò làm việc hiện tại.</p></div></div></header>
            <dl className="reader-card-details">
              <div><dt>Tên tài khoản</dt><dd>{displayEmployeeId}</dd></div>
              <div><dt>Vai trò</dt><dd><Badge tone={isAdmin ? "info" : "brand"}>{data.title}</Badge></dd></div>
              <div><dt>Trạng thái</dt><dd><Status tone={profile?.status === "LOCKED" ? "error" : "success"}>{profile?.status === "LOCKED" ? "Đã khóa" : "Đang hoạt động"}</Status></dd></div>
            </dl>
            <p className="work-role-description"><Icon name="info" size={15} />{data.roleDescription}</p>
          </section>

        </aside>
      </div>
      {toast && <div className="toast-position"><Toast title="Cập nhật thành công" onClose={() => setToast(false)}>Thông tin cá nhân đã được cập nhật.</Toast></div>}
    </div>
  );
}

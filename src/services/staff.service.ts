import type { UserDto } from "../types/api";
import { http } from "./http";

export type StaffRole = "LIBRARIAN" | "ADMIN";

export interface CreateStaffAccountRequest {
  userCode: string;
  fullName: string;
  email: string;
  phone?: string;
  departmentId?: number;
  role: StaffRole;
  password: string;
}

/** Tài khoản nhân viên (thủ thư, quản trị viên): chỉ ADMIN gọi được. */
export const staffService = {
  list(): Promise<UserDto[]> {
    return http.get<UserDto[]>("/api/admin/staff-accounts");
  },

  create(payload: CreateStaffAccountRequest): Promise<UserDto> {
    return http.post<UserDto>("/api/admin/staff-accounts", payload);
  },

  changeRole(id: string, role: StaffRole): Promise<UserDto> {
    return http.put<UserDto>(`/api/admin/staff-accounts/${encodeURIComponent(id)}/role`, { role });
  },

  resetPassword(id: string, password: string): Promise<void> {
    return http.put<void>(`/api/admin/staff-accounts/${encodeURIComponent(id)}/password`, { password });
  },
};

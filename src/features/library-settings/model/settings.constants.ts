import type { UserType } from "./settings.types.ts"
export const userTypeLabels: Record<UserType, string> = {
  STUDENT: "Sinh viên",
  LECTURER: "Giảng viên",
  RESEARCHER: "Nghiên cứu viên",
  STAFF: "Cán bộ",
}
// Ma loai tai lieu catalog dang dung (documents.doc_type); viec muon tra tra chinh sach theo dung ma nay
export const docTypeLabels: Record<string, string> = {
  textbook: "Giáo trình",
  reference: "Tài liệu tham khảo",
}

// Cấu hình tập trung cho ca trực, gán việc và chuyển cấp cảnh báo. Mọi mốc giờ tính theo Asia/Ho_Chi_Minh (UTC+7, không có giờ mùa hè; xem catalog.ts).
// Giá trị null = chưa được chủ dự án chốt: tính năng phụ thuộc sẽ bỏ qua và ghi cảnh báo vào log khi khởi động, không làm sập server.

/** Yêu cầu mới quá số phút này chưa được gán thì báo người trực. Đã chốt. */
export const UNASSIGNED_ALERT_AFTER_MIN = 3;
/** Thợ không nhận việc trong số phút này thì việc quay về hàng chờ. Đã chốt. */
export const TECH_ACCEPT_TIMEOUT_MIN = 5;
/** Cảnh báo chưa ai xử lý sau số phút này thì báo lên admin. */
export const ESCALATE_TO_ADMIN_AFTER_MIN: number | null = 10; // đã chốt
/** Giờ hành chính. Chuyển cấp chạy 24/7 nên hiện chưa dùng; giữ để sau này hiển thị/tính phí. */
export const BUSINESS_HOURS: { startHour: number; endHour: number } | null = null; // TODO: cần chủ dự án xác nhận
/** Vị trí xe cũ hơn số phút này bị đánh dấu "vị trí không cập nhật" khi gán việc. */
export const STALE_LOCATION_MIN: number | null = 15; // đã chốt
/** Số hotline trực hiển thị cho nhân viên khi không có thợ trong ca. */
export const FALLBACK_HOTLINE: string | null = "0877641933"; // TODO: số tạm, cần chủ dự án xác nhận số chính thức
// Khung phụ phí đêm 22:00–06:00: định nghĩa duy nhất ở catalog.ts (isAfterHours), không lặp lại ở đây.

/** Các giá trị chưa chốt, để ghi cảnh báo một lần khi khởi động. */
export const missingDutyConfig = (): string[] => Object.entries({ ESCALATE_TO_ADMIN_AFTER_MIN, BUSINESS_HOURS, STALE_LOCATION_MIN, FALLBACK_HOTLINE })
  .filter(([, value]) => value == null).map(([name]) => name);

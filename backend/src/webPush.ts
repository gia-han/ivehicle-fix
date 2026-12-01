// Web Push tới console (trình duyệt) của điều phối và admin, ký bằng khoá VAPID của máy chủ. Thư viện web-push lo mã hoá nội dung.
import webpush from "web-push";
import type { PushMessage } from "./push.ts";

export interface WebPushSubscription { endpoint: string; keys: { p256dh: string; auth: string } }
/** "gone": trình duyệt đã huỷ đăng ký (404/410); bên gọi xoá đăng ký đó. */
export type WebPushSender = (subscription: WebPushSubscription, message: PushMessage) => Promise<"sent" | "gone" | "failed">;

export function webPushSender(vapid: { publicKey: string; privateKey: string; subject: string }): WebPushSender {
  return async (subscription, message) => {
    try {
      // TTL 1 giờ: cảnh báo cũ hơn thế không còn ý nghĩa; urgency high để điện thoại không trì hoãn.
      await webpush.sendNotification(subscription, JSON.stringify(message), { vapidDetails: vapid, TTL: 3600, urgency: "high" });
      return "sent";
    } catch (error: any) {
      return error?.statusCode === 404 || error?.statusCode === 410 ? "gone" : "failed";
    }
  };
}

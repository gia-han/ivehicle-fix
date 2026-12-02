import { Alert } from 'react-native';
import { api } from './api';
import { currentPositionResult } from './tracking';
import { haptic } from './ui';

// SOS: hỏi lại một lần để tránh bấm nhầm, gửi kèm vị trí hiện tại (nếu lấy được) cho điều phối.
export function sendSos(near?: { latitude: number; longitude: number }) {
  Alert.alert('Gửi SOS cho điều phối?', 'Điều phối thấy ngay cảnh báo kèm vị trí của bạn. Nguy hiểm tính mạng: gọi 113/115 trước.', [
    { text: 'Huỷ', style: 'cancel' },
    {
      text: 'Gửi SOS', style: 'destructive', onPress: () => {
        void (async () => {
          try {
            const location = await currentPositionResult(near);
            await api.sos(location.coords);
            haptic.success();
            Alert.alert('Đã gửi SOS', location.source === 'demo'
              ? 'Điều phối sẽ liên hệ bạn ngay. SOS dùng tọa độ ngẫu nhiên demo, không phải GPS thật.'
              : location.coords ? 'Điều phối sẽ liên hệ bạn ngay.' : `Điều phối sẽ liên hệ bạn ngay. ${location.message}`);
          }
          catch (e) { haptic.error(); Alert.alert('Chưa gửi được SOS', `${e instanceof Error ? e.message : 'Lỗi mạng'}. Hãy gọi điện cho điều phối.`); }
        })();
      },
    },
  ]);
}

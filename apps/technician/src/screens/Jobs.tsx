import { useEffect, useState } from 'react';
import { Linking, RefreshControl, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { OPEN_STATUSES, SHARE_LOCATION_STATUSES, needsMe } from '../actions';
import { flushPending } from '../offline';
import { sendSos } from '../sos';
import { stopTracking } from '../tracking';
import { PROBLEM_LABEL, STATUS_LABEL } from '../labels';
import { usePoll } from '../usePoll';
import { c, t } from '../theme';
import type { Duty, DutyVan, Job } from '../types';
import { appVersion, privacyUrl, serverHost } from '../config';
import { Button, ErrorText, LargeTitle, NavBar, Pill, Row, Screen, Section, Segmented, Sheet, Spinner } from '../ui';
import { PhoneForm } from './Forms';

const where = (j: Job) => (j.latitude != null && j.longitude != null ? `${j.latitude.toFixed(4)}, ${j.longitude.toFixed(4)}` : 'Chưa có vị trí');

export function Jobs({ onOpen, onSettings }: { onOpen: (id: string) => void; onSettings: () => void }) {
  const { data, error, refresh } = usePoll(async () => { await flushPending(); return { jobs: await api.jobs(), duty: await api.duty() }; });
  const [pulling, setPulling] = useState(false);
  const [phone, setPhone] = useState<string | null>(null); // null: chưa tải
  const [editingPhone, setEditingPhone] = useState(false);
  useEffect(() => { api.me().then((u) => setPhone(u.phone ?? '')).catch(() => {}); }, []);
  const jobs = [...(data?.jobs ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const active = jobs.filter(needsMe);
  const done = jobs.filter((j) => !needsMe(j));
  // Không còn ca nào đang trên đường thì tắt hẳn vị trí nền (kể cả khi ca đổi trạng thái lúc màn hình chi tiết đã đóng).
  const travelling = jobs.some((j) => SHARE_LOCATION_STATUSES.has(j.status));
  useEffect(() => { if (data && !travelling) void stopTracking(); }, [data, travelling]);

  const item = (j: Job) => (
    <Row key={j.id} onPress={() => onOpen(j.id)} chevron>
      <View style={{ flex: 1, gap: 4 }} accessible accessibilityLabel={`Ca ${j.vehicle.plateNumber}, ${STATUS_LABEL[j.status]}`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={[t.headline, { color: c.label }]}>{j.vehicle.plateNumber}</Text>
          <Pill text={STATUS_LABEL[j.status]} tone={j.status === 'assigned' ? 'warn' : OPEN_STATUSES.has(j.status) ? 'ok' : j.status === 'completed' && j.paymentStatus !== 'paid' ? 'warn' : 'mute'} />
        </View>
        <Text style={[t.subhead, { color: c.label }]}>{PROBLEM_LABEL[j.problem] ?? j.problem}</Text>
        <Text style={[t.footnote, { color: c.secondary }]} numberOfLines={1}>{[j.vehicle.manufacturer, j.vehicle.model].filter(Boolean).join(' ')} · {where(j)}</Text>
      </View>
    </Row>
  );

  return (
    <Screen refreshControl={<RefreshControl refreshing={pulling} onRefresh={async () => { setPulling(true); await refresh(); setPulling(false); }} />}>
      <NavBar action="Cài đặt" onAction={onSettings} />
      <LargeTitle>Ca của bạn</LargeTitle>
      {data ? <DutySection duty={data.duty} onChanged={refresh} /> : null}
      <ErrorText text={error} />
      {!data ? <Spinner label="Đang tải ca…" /> : jobs.length === 0 ? (
        <View style={{ alignItems: 'center', paddingVertical: 64, gap: 6 }}>
          <Text style={[t.headline, { color: c.label }]}>Chưa có ca nào</Text>
          <Text style={[t.subhead, { color: c.secondary, textAlign: 'center' }]}>Khi điều phối giao ca cho bạn, ca sẽ hiện ở đây. Kéo xuống để làm mới.</Text>
        </View>
      ) : (
        <>
          {active.length ? <Section title="Đang làm">{active.map(item)}</Section> : null}
          {done.length ? <Section title="Đã kết thúc">{done.map(item)}</Section> : null}
        </>
      )}
      <Section title="Khẩn cấp" footer="Gửi cảnh báo kèm vị trí cho điều phối khi bạn gặp nguy hiểm hoặc sự cố trên đường.">
        <Row><Button label="Gửi SOS" tone="destructive" onPress={sendSos} style={{ flex: 1 }} /></Row>
      </Section>
      <Section title="Thông tin" footer="Vị trí xe chỉ được gửi khi bạn đang trên đường tới khách. Tới nơi là app ngừng gửi.">
        {phone != null ? <Row label="Số điện thoại" value={phone || 'Chưa có'} onPress={() => setEditingPhone(true)} chevron /> : null}
        <Row label="Phiên bản" value={appVersion} />
        <Row label="Máy chủ" value={serverHost} />
        <Row label="Tài khoản & vai trò" value="Cài đặt" onPress={onSettings} chevron />
        {privacyUrl ? <Row onPress={() => { void Linking.openURL(privacyUrl!); }} chevron><Text style={[t.body, { color: c.tint }]}>Chính sách quyền riêng tư</Text></Row> : null}
      </Section>
      {editingPhone && phone != null ? (
        <Sheet title="Số điện thoại" onClose={() => setEditingPhone(false)}>
          <PhoneForm current={phone} onSubmit={async (p) => { setPhone((await api.setPhone(p)).phone ?? ''); setEditingPhone(false); }} />
        </Sheet>
      ) : null}
    </Screen>
  );
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
const problemText = (e: unknown) => (e instanceof ApiError ? e.message : 'Không thực hiện được, thử lại sau');

/** Kỹ thuật viên tự chọn chế độ; backend xác nhận và kiểm soát cả hai lần chuyển ca. */
function DutySection({ duty, onChanged }: { duty: Duty; onChanged: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [choosingVehicle, setChoosingVehicle] = useState(false);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const mode = duty.onDutySince ? 'on' : 'off';
  const run = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    setBusy(true);
    try { await fn(); await onChanged(); return true; } catch (e) { setActionError(problemText(e)); return false; } finally { setBusy(false); }
  };
  const start = async (van: DutyVan) => {
    if (await run(() => api.startDuty(van.id))) setChoosingVehicle(false);
  };
  const end = async () => {
    if (await run(api.endDuty)) setConfirmingEnd(false);
  };
  const changeMode = (nextMode: 'on' | 'off') => {
    if (busy || nextMode === mode) return;
    if (nextMode === 'off') {
      setConfirmingEnd(true);
    } else if (duty.freeVehicles.length) {
      setActionError(null);
      setChoosingVehicle(true);
    } else {
      setActionError('Hiện không có xe cứu hộ trống. Vui lòng liên hệ điều phối.');
    }
  };
  return (
    <>
      <Section title="Chế độ làm việc" footer={duty.onDutySince
        ? 'Còn việc đang mở thì hệ thống chưa cho kết thúc ca.'
        : duty.freeVehicles.length
          ? 'Chọn “Vào ca làm” rồi chọn xe để bắt đầu nhận việc.'
          : 'Không có xe cứu hộ trống. Vui lòng liên hệ điều phối.'}>
        <Segmented options={[['on', 'Vào ca làm'], ['off', 'Hết ca']] as const} value={mode} onChange={changeMode} />
        {duty.onDutySince ? <>
          <Row label="Trạng thái" value="Đang trong ca" />
          <Row label="Bắt đầu" value={hhmm(duty.onDutySince)} />
          {duty.vehicle ? <Row label="Xe" value={`${duty.vehicle.name} · ${duty.vehicle.plateNumber}`} /> : null}
        </> : <Row label="Trạng thái" value="Đang hết ca" />}
      </Section>
      {!choosingVehicle && !confirmingEnd ? <ErrorText text={actionError} /> : null}
      {choosingVehicle ? (
        <Sheet title="Chọn xe để vào ca" onClose={() => setChoosingVehicle(false)}>
          <ErrorText text={actionError} />
          {duty.freeVehicles.length ? duty.freeVehicles.map((van) => (
            <Row key={van.id} label={van.name} value={van.plateNumber} onPress={busy ? undefined : () => { void start(van); }} chevron />
          )) : <Row label="Không còn xe trống. Hãy làm mới hoặc liên hệ điều phối." />}
        </Sheet>
      ) : null}
      {confirmingEnd ? (
        <Sheet title="Xác nhận hết ca" onClose={() => setConfirmingEnd(false)}>
          <Text style={[t.subhead, { color: c.secondary, marginBottom: 14 }]}>
            Điều phối sẽ không giao việc mới cho bạn và xe sẽ được trả lại cho người khác.
          </Text>
          {duty.vehicle ? <Row label="Xe được trả" value={`${duty.vehicle.name} · ${duty.vehicle.plateNumber}`} /> : null}
          <ErrorText text={actionError} />
          <Button label="Xác nhận hết ca" tone="destructive" busy={busy} onPress={() => { void end(); }} />
        </Sheet>
      ) : null}
    </>
  );
}

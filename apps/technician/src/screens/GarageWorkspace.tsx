import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { ApiError, api, photoSource } from '../api';
import { directionsUrl } from '../geo';
import type {
  AuditEntry, Branch, GarageActivity, GarageBooking, GarageDutyOverview, GarageExpense, GarageMaintenance,
  GarageSosAlert, GarageVehicle, Job, Part, RepairProposal, RepairProposalInput, Role, WeeklyHours,
  StockItem, StockMovement, User, Van,
} from '../types';
import { CATEGORY_LABEL, LINE_LABEL, PROBLEM_LABEL, RESOLUTION_LABEL } from '../labels';
import { c, t } from '../theme';
import { Button, ErrorText, Field, LargeTitle, NavBar, Notice, Pill, Row, Screen, Section, Segmented, Sheet, Spinner } from '../ui';

type Props = { user: User; onSettings: () => void };
type Tab = 'overview' | 'dispatch' | 'bookings' | 'customers' | 'fleet' | 'stock' | 'move' | 'ledger';
type Queue = 'open' | 'waiting' | 'closed';
type VehicleTab = 'quotes' | 'service' | 'costs' | 'history' | 'rescue';
type MoveKind = 'receive' | 'transfer' | 'writeOff';
type Candidate = Awaited<ReturnType<typeof api.jobCandidates>>[number];
type VehicleRecords = {
  vehicle: GarageVehicle;
  maintenance: GarageMaintenance[];
  expenses: GarageExpense[];
  activities: GarageActivity[];
  proposals: RepairProposal[];
};
type NoteAction =
  | { kind: 'cancelJob'; id: string }
  | { kind: 'quoteReview'; id: string; approve: boolean }
  | { kind: 'quoteDecision'; id: string; approve: boolean }
  | { kind: 'acceptance'; id: string; accept: boolean }
  | { kind: 'resolveSos'; id: string }
  | { kind: 'cancelBooking'; id: string };
type WorkspaceSheet =
  | { kind: 'assign'; job: Job }
  | { kind: 'note'; action: NoteAction }
  | { kind: 'invite' }
  | { kind: 'rerole'; account: User }
  | { kind: 'part' }
  | { kind: 'partQr'; part: Part }
  | { kind: 'van' }
  | { kind: 'branchHours'; branch: Branch };
type GarageData = {
  jobs: Job[]; bookings: GarageBooking[]; vehicles: GarageVehicle[]; vans: Van[]; duty: GarageDutyOverview | null;
  sos: GarageSosAlert[]; branches: Branch[]; stock: StockItem[]; parts: Part[]; movements: StockMovement[];
  users: User[]; audit: AuditEntry[];
};

const emptyData: GarageData = {
  jobs: [], bookings: [], vehicles: [], vans: [], duty: null, sos: [], branches: [], stock: [], parts: [], movements: [], users: [], audit: [],
};
const openStatuses = new Set<Job['status']>(['requested', 'assigned', 'en_route', 'on_site', 'quote_review', 'quote_sent', 'in_progress', 'awaiting_acceptance']);
const busyStatuses = new Set<Job['status']>(['assigned', 'en_route', 'on_site', 'quote_review', 'quote_sent', 'in_progress']);
const statusNames: Record<Job['status'], string> = {
  requested: 'Chờ điều phối', assigned: 'Đã giao', en_route: 'Đang tới', on_site: 'Đã tới',
  quote_review: 'Chờ duyệt giá', quote_sent: 'Chờ khách duyệt', in_progress: 'Đang xử lý',
  awaiting_acceptance: 'Chờ nghiệm thu', completed: 'Hoàn tất', unresolved: 'Chưa xử lý được', cancelled: 'Đã hủy',
};
const bookingNames: Record<GarageBooking['status'], string> = {
  requested: 'Chờ xác nhận', confirmed: 'Đã xác nhận', completed: 'Hoàn tất', cancelled: 'Đã hủy',
};
const quoteNames: Record<string, string> = { proposed: 'Chờ điều phối', sent: 'Chờ khách', approved: 'Khách đã duyệt', rejected: 'Bị trả lại', superseded: 'Đã thay thế' };
const severityNames: Record<RepairProposal['severity'], string> = { good: 'Tốt', monitor: 'Theo dõi', attention: 'Cần chú ý', critical: 'Nguy cấp' };
const decisionNames: Record<RepairProposal['decision'], string> = { pending: 'Chờ khách duyệt', approved: 'Đã duyệt', declined: 'Đã từ chối' };
const proposalLineNames: Record<RepairProposal['lines'][number]['kind'], string> = { part: 'Phụ tùng', labor: 'Công thợ', serviceFee: 'Phí dịch vụ', tax: 'Thuế' };
const roleTitle: Record<Role, string> = {
  customer: 'Khách hàng', staff: 'Điều phối', warehouse: 'Thủ kho', technician: 'Kỹ thuật viên', admin: 'Quản trị',
};
const movementNames: Record<string, string> = {
  receive: 'Nhập kho', transfer: 'Chuyển kho', writeOff: 'Xuất hủy', consume: 'Dùng cho việc', return: 'Hoàn về xe',
};
const auditNames: Record<string, string> = {
  'account.invite': 'Cấp quyền và mã đăng nhập', 'account.revoke': 'Thu hồi quyền', 'job.cancel': 'Hủy việc cứu hộ',
  'stock.writeOff': 'Xuất hủy vật tư', 'booking.cancel': 'Hủy lịch hẹn', 'quote.approve_on_behalf': 'Duyệt báo giá thay khách',
  'quote.reject_on_behalf': 'Từ chối báo giá thay khách', 'acceptance.accept_on_behalf': 'Nghiệm thu thay khách',
  'acceptance.reject_on_behalf': 'Báo chưa ổn thay khách', 'payment.confirm': 'Đối soát khoản thu',
  'sos.resolve': 'Đóng cảnh báo SOS', 'duty.forceEnd': 'Buộc kết thúc ca', 'branch.hours.update': 'Cập nhật giờ garage',
};
const permissions = [
  ['Xem hàng đợi và giao việc cứu hộ', 'Có', 'Không', 'Việc được giao', 'Có'],
  ['Hủy việc cứu hộ', 'Có', 'Không', 'Không', 'Có'],
  ['Quản lý đội xe', 'Có', 'Xem', 'Chọn xe khi vào ca', 'Có'],
  ['Vào ca / hết ca', 'Có', 'Không', 'Có', 'Vào ca; buộc kết thúc ca người khác'],
  ['Lịch hẹn: xác nhận, hoàn tất, hủy', 'Có', 'Không', 'Không', 'Có'],
  ['Hồ sơ xe khách, báo giá, ghi bảo dưỡng', 'Có', 'Không', 'Không', 'Có'],
  ['Xem tồn kho', 'Xem', 'Có', 'Xe của mình', 'Có'],
  ['Nhập, chuyển, xuất hủy, thêm vật tư cứu hộ', 'Không', 'Có', 'Không', 'Có'],
  ['Duyệt báo giá cứu hộ, quyết định thay khách', 'Có', 'Không', 'Lập báo giá', 'Có'],
  ['Ghi vật tư dùng cho việc, ảnh, trạng thái, thu tiền', 'Không', 'Không', 'Có', 'Không'],
  ['Đối soát khoản thu', 'Không', 'Không', 'Không', 'Có'],
  ['Nhận và xử lý SOS', 'Có', 'Không', 'Gửi SOS', 'Có'],
  ['Tài khoản và nhật ký thao tác', 'Không', 'Không', 'Không', 'Có'],
];

const money = (amount: number) => `${amount.toLocaleString('vi-VN')} đ`;
const when = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const errorMessage = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;

async function loadGarageData(role: Role, vehicleQuery: string): Promise<GarageData> {
  const dispatch = role === 'staff' || role === 'admin';
  const warehouse = role === 'warehouse' || role === 'admin';
  const [
    branches, jobs, bookings, vehicles, vans, duty, sos, stock, parts, movements, users, audit,
  ] = await Promise.all([
    api.catalogBranches(),
    dispatch ? api.jobs() : Promise.resolve([] as Job[]),
    dispatch ? api.staffBookings() : Promise.resolve([] as GarageBooking[]),
    dispatch ? api.searchGarageVehicles(vehicleQuery) : Promise.resolve([] as GarageVehicle[]),
    dispatch || warehouse ? api.allVans() : Promise.resolve([] as Van[]),
    dispatch ? api.staffDuty() : Promise.resolve(null),
    dispatch ? api.staffSos() : Promise.resolve([] as GarageSosAlert[]),
    warehouse ? api.stock() : Promise.resolve([] as StockItem[]),
    warehouse ? api.parts() : Promise.resolve([] as Part[]),
    warehouse ? api.stockMovements() : Promise.resolve([] as StockMovement[]),
    role === 'admin' ? api.users() : Promise.resolve([] as User[]),
    role === 'admin' ? api.adminAudit() : Promise.resolve([] as AuditEntry[]),
  ]);
  return { branches, jobs, bookings, vehicles, vans, duty, sos, stock, parts, movements, users, audit };
}

function MapBoard({ data, selectedJobId, onSelectJob, onOpenMap }: {
  data: GarageData; selectedJobId: string | null; onSelectJob: (id: string) => void; onOpenMap: (latitude: number, longitude: number) => void;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.max(280, screenWidth - 32);
  const points: { id: string; kind: 'branch' | 'van' | 'job'; label: string; latitude: number; longitude: number; jobId?: string }[] = [
    ...data.branches.map((branch) => ({ id: `branch:${branch.id}`, kind: 'branch' as const, label: branch.name.replace(/^iVehicle /, ''), latitude: branch.latitude, longitude: branch.longitude })),
    ...data.vans.filter((van) => van.latitude != null && van.longitude != null).map((van) => ({ id: `van:${van.id}`, kind: 'van' as const, label: van.name, latitude: van.latitude!, longitude: van.longitude! })),
    ...data.jobs.filter((job) => openStatuses.has(job.status) && job.latitude != null && job.longitude != null)
      .map((job) => ({ id: `job:${job.id}`, kind: 'job' as const, label: job.vehicle.plateNumber, latitude: job.latitude!, longitude: job.longitude!, jobId: job.id })),
  ];
  const minLat = Math.min(...points.map((point) => point.latitude));
  const maxLat = Math.max(...points.map((point) => point.latitude));
  const minLon = Math.min(...points.map((point) => point.longitude));
  const maxLon = Math.max(...points.map((point) => point.longitude));
  const spanLat = Math.max(maxLat - minLat, 0.015);
  const spanLon = Math.max(maxLon - minLon, 0.015);
  const xRoom = Math.max(width - 120, 160);
  const yRoom = 190;
  const left = (longitude: number) => 12 + ((longitude - minLon) / spanLon) * xRoom;
  const top = (latitude: number) => 12 + ((maxLat - latitude) / spanLat) * yRoom;
  return (
    <View>
      <View accessibilityLabel="Sơ đồ vị trí cứu hộ, xe và chi nhánh" style={{ width, height: 225, backgroundColor: c.field, borderRadius: 16, overflow: 'hidden', position: 'relative' }}>
        {[0, 1, 2, 3].map((line) => <View key={`h${line}`} style={{ position: 'absolute', top: 28 + line * 54, width, height: 1, backgroundColor: c.separator }} />)}
        {[0, 1, 2, 3, 4].map((line) => <View key={`v${line}`} style={{ position: 'absolute', left: 32 + line * Math.max((width - 64) / 4, 1), height: 225, width: 1, backgroundColor: c.separator }} />)}
        {points.map((point) => {
          const color = point.kind === 'job' ? c.red : point.kind === 'van' ? c.tint : c.green;
          return (
            <Pressable key={point.id} accessibilityRole="button" accessibilityLabel={`${point.kind === 'job' ? 'Yêu cầu' : point.kind === 'van' ? 'Xe cứu hộ' : 'Chi nhánh'} ${point.label}`}
              onPress={() => point.jobId ? onSelectJob(point.jobId) : onOpenMap(point.latitude, point.longitude)}
              style={{ position: 'absolute', left: Math.min(left(point.longitude), width - 112), top: Math.min(top(point.latitude), 195), maxWidth: 112, alignItems: 'center' }}>
              <View style={{ width: point.kind === 'job' && point.jobId === selectedJobId ? 20 : 14, height: point.kind === 'job' && point.jobId === selectedJobId ? 20 : 14, borderRadius: 10, backgroundColor: color, borderWidth: 2, borderColor: c.surface }} />
              <Text numberOfLines={1} style={[t.footnote, { color: c.label, backgroundColor: c.surface, paddingHorizontal: 4, borderRadius: 4 }]}>{point.label}</Text>
            </Pressable>
          );
        })}
        {!points.length ? <Text style={[t.subhead, { color: c.secondary, padding: 18 }]}>Chưa có vị trí để hiển thị.</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
        {([['Yêu cầu', c.red], ['Xe cứu hộ', c.tint], ['Chi nhánh', c.green]] as const).map(([label, color]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} />
            <Text style={[t.footnote, { color: c.secondary }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const weekDays = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
type HourRangeDraft = { open: string; close: string };

function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function parseMinute(value: string, close: boolean): number | undefined {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value.trim());
  if (!match) return undefined;
  const hour = Number(match[1]), minute = Number(match[2]);
  if (hour === 24 && minute === 0 && close) return 1440;
  return hour < 24 ? hour * 60 + minute : undefined;
}

function BranchHoursEditor({ branch, busy, error, onClose, onSave }: {
  branch: Branch; busy: boolean; error: string | null; onClose: () => void; onSave: (hours: WeeklyHours) => void;
}) {
  const [draft, setDraft] = useState<HourRangeDraft[][]>(() => branch.weeklyHours.map((day) =>
    day.map(([open, close]) => ({ open: formatMinute(open), close: formatMinute(close) }))));
  const [localError, setLocalError] = useState<string | null>(null);

  const updateDay = (day: number, intervals: HourRangeDraft[]) =>
    setDraft((current) => current.map((existing, index) => index === day ? intervals : existing));
  const save = () => {
    const hours: WeeklyHours = [];
    for (const day of draft) {
      const intervals: [number, number][] = [];
      for (const interval of day) {
        const open = parseMinute(interval.open, false), close = parseMinute(interval.close, true);
        if (open === undefined || close === undefined || open === close) {
          setLocalError('Nhập giờ theo dạng HH:MM; giờ đóng có thể là 24:00.');
          return;
        }
        intervals.push([open, close]);
      }
      hours.push(intervals);
    }
    setLocalError(null);
    onSave(hours);
  };

  return (
    <Sheet title={`Giờ hoạt động · ${branch.name}`} onClose={onClose}>
      <ErrorText text={localError ?? error} />
      <Text style={[t.footnote, { color: c.secondary, marginHorizontal: 4, marginBottom: 10 }]}>
        Giờ Việt Nam. Có thể thêm nhiều khung giờ trong ngày; giờ mở sau giờ đóng được hiểu là qua nửa đêm.
      </Text>
      {weekDays.map((dayName, dayIndex) => (
        <View key={dayName} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.separator }}>
          <Text style={[t.headline, { color: c.label, marginBottom: 8 }]}>{dayName}</Text>
          {draft[dayIndex]!.map((interval, intervalIndex) => (
            <View key={`${dayIndex}:${intervalIndex}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label="Mở" value={interval.open} onChangeText={(open) => updateDay(dayIndex, draft[dayIndex]!.map((item, index) => index === intervalIndex ? { ...item, open } : item))}
                  placeholder="08:00" autoCapitalize="none" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Đóng" value={interval.close} onChangeText={(close) => updateDay(dayIndex, draft[dayIndex]!.map((item, index) => index === intervalIndex ? { ...item, close } : item))}
                  placeholder="18:00" autoCapitalize="none" />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Xóa khung giờ ${dayName}`} onPress={() => updateDay(dayIndex, draft[dayIndex]!.filter((_, index) => index !== intervalIndex))}
                style={{ padding: 10 }}>
                <Text style={[t.footnote, { color: c.red }]}>Xóa</Text>
              </Pressable>
            </View>
          ))}
          {!draft[dayIndex]!.length ? <Text style={[t.footnote, { color: c.secondary, marginBottom: 8 }]}>Nghỉ cả ngày</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            <Button label="Thêm khung giờ" tone="tinted" onPress={() => updateDay(dayIndex, [...draft[dayIndex]!, { open: '08:00', close: '18:00' }])} />
            <Button label="Mở 24/24" tone="tinted" onPress={() => updateDay(dayIndex, [{ open: '00:00', close: '24:00' }])} />
            <Button label="Nghỉ" tone="tinted" onPress={() => updateDay(dayIndex, [])} />
          </View>
        </View>
      ))}
      <Button label="Lưu lịch hoạt động" busy={busy} onPress={save} />
    </Sheet>
  );
}

export function GarageWorkspace({ user, onSettings }: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const compactPermissions = screenWidth < 640;
  const [tab, setTab] = useState<Tab>(user.role === 'warehouse' ? 'stock' : user.role === 'admin' ? 'overview' : 'dispatch');
  const [data, setData] = useState<GarageData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [sheet, setSheet] = useState<WorkspaceSheet | null>(null);
  const [queue, setQueue] = useState<Queue>('open');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [assignNote, setAssignNote] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [bookingFilter, setBookingFilter] = useState<'todo' | 'upcoming' | 'done' | 'all'>('todo');
  const [bookingBranch, setBookingBranch] = useState('');
  const [vehicleQuery, setVehicleQuery] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [vehicleRecords, setVehicleRecords] = useState<VehicleRecords | null>(null);
  const [vehicleTab, setVehicleTab] = useState<VehicleTab>('quotes');
  const [quoteDraft, setQuoteDraft] = useState<RepairProposalInput>({
    component: '', condition: '', severity: 'attention', recommendation: '',
    lines: [{ title: '', kind: 'part', quantity: 1, unitPriceVnd: 0 }],
  });
  const [maintenanceDraft, setMaintenanceDraft] = useState({
    title: '', date: today(), odometer: '', intervalDays: '180', intervalKm: '10000', costVnd: '',
  });
  const [stockQuery, setStockQuery] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const [moveKind, setMoveKind] = useState<MoveKind>('transfer');
  const [moveDraft, setMoveDraft] = useState({ partId: '', from: '', to: '', quantity: '1', note: '' });
  const [partDraft, setPartDraft] = useState({ name: '', unitPrice: '' });
  const [vanDraft, setVanDraft] = useState({ name: '', plateNumber: '' });
  const [inviteDraft, setInviteDraft] = useState({ email: '', displayName: '', role: 'technician' as Exclude<Role, 'customer'> });
  const [roleDraft, setRoleDraft] = useState<Exclude<Role, 'customer'>>('technician');
  const [inviteResult, setInviteResult] = useState<{ email: string | null; role: Role; code: string; expiresAt: string } | null>(null);

  const isDispatch = user.role === 'staff' || user.role === 'admin';
  const isWarehouse = user.role === 'warehouse' || user.role === 'admin';
  const tabs = useMemo<[Tab, string][]>(() => {
    const list: [Tab, string][] = [];
    if (user.role === 'admin') list.push(['overview', 'Tổng quan']);
    if (isDispatch) list.push(['dispatch', 'Điều phối'], ['bookings', 'Lịch hẹn'], ['customers', 'Khách & xe'], ['fleet', 'Đội xe']);
    if (isWarehouse) list.push(['stock', 'Tồn kho'], ['move', 'Nhập & chuyển'], ['ledger', 'Sổ kho']);
    return list;
  }, [isDispatch, isWarehouse, user.role]);
  const activeTab = tabs.some(([id]) => id === tab) ? tab : tabs[0]?.[0] ?? 'dispatch';
  const refresh = () => setReloadKey((value) => value + 1);

  useEffect(() => {
    let active = true;
    let fetching = false;
    const sync = async () => {
      if (!active || fetching) return;
      fetching = true;
      try {
        const next = await loadGarageData(user.role, searchTerm);
        if (active) { setData(next); setLastUpdated(new Date()); setError(null); }
      } catch (e) {
        if (active) setError(errorMessage(e, 'Không tải được dữ liệu gara'));
      } finally {
        fetching = false;
        if (active) setLoading(false);
      }
    };
    void sync();
    const timer = setInterval(() => { void sync(); }, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [user.role, reloadKey, searchTerm]);

  async function runAction<T>(action: () => Promise<T>, reload = true): Promise<T | undefined> {
    if (busy) return undefined;
    setBusy(true); setError(null);
    try {
      const result = await action();
      setSheet(null);
      if (reload) refresh();
      return result;
    } catch (e) { setError(errorMessage(e, 'Không thực hiện được thao tác')); }
    finally { setBusy(false); }
  }

  const jobs = data.jobs;
  const queueJobs = useMemo(() => {
    const allOpen = jobs.filter((job) => openStatuses.has(job.status));
    const waiting = jobs.filter((job) => job.status === 'requested');
    const closed = jobs.filter((job) => !openStatuses.has(job.status));
    const age = (a: Job, b: Job) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (queue === 'waiting') return [...waiting].sort(age);
    if (queue === 'closed') return [...closed].sort((a, b) => age(b, a));
    return [...allOpen].sort((a, b) =>
      Number(b.status === 'requested' || b.status === 'quote_review') - Number(a.status === 'requested' || a.status === 'quote_review') || age(a, b));
  }, [jobs, queue]);
  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? queueJobs[0] ?? null;
  const branchLocations = data.branches.map((branch) => [`branch:${branch.id}`, branch.name.replace(/^iVehicle /, '')] as const);
  const vanLocations = data.vans.map((van) => [`van:${van.id}`, `${van.name} · ${van.plateNumber}`] as const);
  const locations = [...branchLocations, ...vanLocations];
  const locationName = (location: string) => locations.find(([id]) => id === location)?.[1] ?? location;
  const onHand = (partId: string, location: string) => data.stock.find((item) => item.part.id === partId && item.location === location)?.onHand ?? 0;
  const currentTime = lastUpdated?.getTime() ?? 0;
  const overdueJobs = jobs.filter((job) => job.status === 'requested' && currentTime - new Date(job.createdAt).getTime() > 15 * 60_000).length;
  const lowStock = data.stock.filter((item) => item.onHand > 0 && item.onHand <= (item.location.startsWith('van:') ? 1 : 3));

  function openMap(latitude: number, longitude: number) {
    const url = directionsUrl({ latitude, longitude }, Platform.OS === 'ios' ? 'apple' : 'google');
    void Linking.openURL(url).catch((e: unknown) => setError(errorMessage(e, 'Không mở được bản đồ')));
  }

  async function openAssign(job: Job) {
    setCandidateLoading(true); setError(null);
    try {
      setCandidates(await api.jobCandidates(job.id));
      setAssignNote('');
      setSheet({ kind: 'assign', job });
    } catch (e) { setError(errorMessage(e, 'Không tải được kỹ thuật viên đang trực')); }
    finally { setCandidateLoading(false); }
  }

  function showNote(action: NoteAction) {
    setNoteDraft('');
    setError(null);
    setSheet({ kind: 'note', action });
  }

  async function submitNote() {
    if (sheet?.kind !== 'note') return;
    const { action } = sheet;
    const note = noteDraft.trim();
    if ((action.kind === 'quoteDecision' || action.kind === 'acceptance' || (action.kind === 'quoteReview' && !action.approve)) && !note) {
      setError('Ghi chú/căn cứ là bắt buộc cho thao tác này.');
      return;
    }
    await runAction(async () => {
      if (action.kind === 'cancelJob') await api.cancelRescue(action.id, note);
      else if (action.kind === 'quoteReview') await api.reviewJobQuote(action.id, action.approve, note);
      else if (action.kind === 'quoteDecision') await api.decideJobQuote(action.id, action.approve, note);
      else if (action.kind === 'acceptance') await api.acceptJobWork(action.id, action.accept, note);
      else if (action.kind === 'resolveSos') await api.resolveSos(action.id, note);
      else await api.updateBookingStatus(action.id, 'cancelled', note);
    });
  }

  function cancelJob(job: Job) {
    Alert.alert('Hủy yêu cầu cứu hộ?', 'Khách hàng sẽ thấy trạng thái đã hủy.', [
      { text: 'Giữ lại', style: 'cancel' },
      { text: 'Tiếp tục', style: 'destructive', onPress: () => showNote({ kind: 'cancelJob', id: job.id }) },
    ]);
  }

  function updateBooking(booking: GarageBooking, status: 'confirmed' | 'completed' | 'cancelled') {
    if (status === 'cancelled') {
      Alert.alert('Hủy lịch hẹn?', 'Khách sẽ thấy ghi chú trong ứng dụng.', [
        { text: 'Giữ lịch', style: 'cancel' },
        { text: 'Tiếp tục', style: 'destructive', onPress: () => showNote({ kind: 'cancelBooking', id: booking.id }) },
      ]);
    } else {
      void runAction(() => api.updateBookingStatus(booking.id, status));
    }
  }

  async function findVehicle(id: string, hint?: string) {
    const inList = data.vehicles.find((vehicle) => vehicle.id === id);
    if (inList) return inList;
    const found = await api.searchGarageVehicles(hint ?? '');
    return found.find((vehicle) => vehicle.id === id);
  }

  async function openVehicle(id: string, hint?: string) {
    await runAction(async () => {
      const vehicle = await findVehicle(id, hint);
      if (!vehicle) throw new Error('Không tìm thấy xe trong hồ sơ gara. Tìm lại theo biển số hoặc email khách.');
      const [maintenance, expenses, activities, proposals] = await Promise.all([
        api.garageVehicleMaintenance(id), api.garageVehicleExpenses(id), api.garageVehicleActivities(id), api.garageVehicleProposals(id),
      ]);
      setVehicleRecords({ vehicle, maintenance, expenses, activities, proposals });
      setVehicleTab('quotes');
      setQuoteDraft({ component: '', condition: '', severity: 'attention', recommendation: '', lines: [{ title: '', kind: 'part', quantity: 1, unitPriceVnd: 0 }] });
      setTab('customers');
    }, false);
  }

  const searchVehicles = () => {
    setSearchTerm(vehicleQuery.trim());
    refresh();
  };

  function openRefill(item: StockItem) {
    const source = data.branches.map((branch) => `branch:${branch.id}`)
      .filter((location) => location !== item.location)
      .sort((a, b) => onHand(item.part.id, b) - onHand(item.part.id, a))
      .find((location) => onHand(item.part.id, location) > 0);
    setMoveKind(source ? 'transfer' : 'receive');
    setMoveDraft({ partId: item.part.id, from: source ?? '', to: item.location, quantity: '1', note: '' });
    setTab('move');
  }

  async function saveMaintenance() {
    if (!vehicleRecords) return;
    const odometer = Number(maintenanceDraft.odometer);
    const intervalDays = Number(maintenanceDraft.intervalDays);
    const intervalKm = Number(maintenanceDraft.intervalKm);
    const costVnd = maintenanceDraft.costVnd ? Number(maintenanceDraft.costVnd) : 0;
    if (!maintenanceDraft.title.trim() || !maintenanceDraft.date || !Number.isSafeInteger(odometer) || odometer < vehicleRecords.vehicle.odometer ||
      !Number.isSafeInteger(intervalDays) || intervalDays < 1 || intervalDays > 3650 || !Number.isSafeInteger(intervalKm) || intervalKm < 100 || intervalKm > 200000 ||
      !Number.isSafeInteger(costVnd) || costVnd < 0) {
      setError('Kiểm tra hạng mục, ngày, ODO (không nhỏ hơn ODO hiện tại), chu kỳ và chi phí.');
      return;
    }
    await runAction(async () => {
      await api.addGarageMaintenance(vehicleRecords.vehicle.id, {
        title: maintenanceDraft.title.trim(), performedAt: new Date(`${maintenanceDraft.date}T09:00:00+07:00`).toISOString(),
        odometer, intervalDays, intervalKm, costVnd,
      });
      const [maintenance, expenses, activities, proposals] = await Promise.all([
        api.garageVehicleMaintenance(vehicleRecords.vehicle.id), api.garageVehicleExpenses(vehicleRecords.vehicle.id),
        api.garageVehicleActivities(vehicleRecords.vehicle.id), api.garageVehicleProposals(vehicleRecords.vehicle.id),
      ]);
      setVehicleRecords({ ...vehicleRecords, maintenance, expenses, activities, proposals });
      setMaintenanceDraft({ title: '', date: today(), odometer: '', intervalDays: '180', intervalKm: '10000', costVnd: '' });
    });
  }

  async function saveProposal() {
    if (!vehicleRecords) return;
    const lines = quoteDraft.lines.map((line) => ({
      title: line.title.trim(), kind: line.kind, quantity: Number(line.quantity), unitPriceVnd: Number(line.unitPriceVnd),
    }));
    if (!quoteDraft.component.trim() || !quoteDraft.condition.trim() || !quoteDraft.recommendation.trim() ||
      lines.some((line) => !line.title || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 1000 ||
        !Number.isSafeInteger(line.unitPriceVnd) || line.unitPriceVnd < 0)) {
      setError('Điền đầy đủ bộ phận, tình trạng, khuyến nghị và các dòng báo giá hợp lệ.');
      return;
    }
    const proposal: RepairProposalInput = { ...quoteDraft, component: quoteDraft.component.trim(), condition: quoteDraft.condition.trim(), recommendation: quoteDraft.recommendation.trim(), lines };
    await runAction(async () => {
      await api.addRepairProposal(vehicleRecords.vehicle.id, proposal);
      const [maintenance, expenses, activities, proposals] = await Promise.all([
        api.garageVehicleMaintenance(vehicleRecords.vehicle.id), api.garageVehicleExpenses(vehicleRecords.vehicle.id),
        api.garageVehicleActivities(vehicleRecords.vehicle.id), api.garageVehicleProposals(vehicleRecords.vehicle.id),
      ]);
      setVehicleRecords({ ...vehicleRecords, maintenance, expenses, activities, proposals });
      setQuoteDraft({ component: '', condition: '', severity: 'attention', recommendation: '', lines: [{ title: '', kind: 'part', quantity: 1, unitPriceVnd: 0 }] });
    });
  }

  async function submitMovement() {
    const quantity = Number(moveDraft.quantity);
    if (!moveDraft.partId || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000 ||
      (moveKind !== 'receive' && !moveDraft.from) || (moveKind !== 'writeOff' && !moveDraft.to) ||
      (moveKind === 'transfer' && moveDraft.from === moveDraft.to) ||
      (moveKind === 'writeOff' && !moveDraft.note.trim())) {
      setError('Chọn vật tư, nơi đi/đến hợp lệ, số lượng nguyên dương và ghi lý do khi xuất hủy.');
      return;
    }
    if (moveKind !== 'receive' && quantity > onHand(moveDraft.partId, moveDraft.from)) {
      setError(`Kho ${locationName(moveDraft.from)} không đủ tồn cho số lượng này.`);
      return;
    }
    await runAction(async () => {
      await api.stockMovement({
        partId: moveDraft.partId, quantity,
        ...(moveKind === 'receive' ? {} : { from: moveDraft.from }),
        ...(moveKind === 'writeOff' ? {} : { to: moveDraft.to }),
        note: moveDraft.note.trim(),
      });
      setMoveDraft({ partId: '', from: '', to: '', quantity: '1', note: '' });
    });
  }

  async function createPart() {
    const unitPriceVnd = Number(partDraft.unitPrice);
    if (!partDraft.name.trim() || !partDraft.unitPrice.trim() || !Number.isSafeInteger(unitPriceVnd) || unitPriceVnd < 0) {
      setError('Nhập tên vật tư cứu hộ và giá hợp lệ.');
      return;
    }
    const created = await runAction(() => api.createPart({ name: partDraft.name.trim(), unitPriceVnd }));
    if (created) {
      setPartDraft({ name: '', unitPrice: '' });
      setSheet({ kind: 'partQr', part: created });
    }
  }

  async function createVan() {
    if (!vanDraft.name.trim() || !vanDraft.plateNumber.trim()) { setError('Nhập tên xe và biển số.'); return; }
    await runAction(async () => {
      await api.createRescueVehicle(vanDraft.name.trim(), vanDraft.plateNumber.trim());
      setVanDraft({ name: '', plateNumber: '' });
    });
  }

  async function createAccount(account?: User) {
    const email = account?.email ?? inviteDraft.email.trim();
    const name = account?.displayName;
    const role = account ? roleDraft : inviteDraft.role;
    if (!email || !email.includes('@')) { setError('Nhập email hợp lệ.'); return; }
    await runAction(async () => {
      const result = await api.inviteUser(email, role, name ?? inviteDraft.displayName);
      setInviteResult({ email: result.user.email, role: result.user.role, code: result.signInCode, expiresAt: result.expiresAt });
      setInviteDraft({ email: '', displayName: '', role: 'technician' });
    });
  }

  function resolveSos(alert: GarageSosAlert) {
    showNote({ kind: 'resolveSos', id: alert.id });
  }

  function handleTabAction(nextTab: Tab) {
    setTab(nextTab);
    setSheet(null);
  }

  const staffDuty = data.duty;
  const technicianCount = data.users.filter((account) => account.role === 'technician').length;
  const openCount = jobs.filter((job) => openStatuses.has(job.status)).length;
  const currentDay = new Date(currentTime).toDateString();
  const completedToday = jobs.filter((job) => job.status === 'completed' && new Date(job.updatedAt).toDateString() === currentDay).length;
  const staffedVans = data.vans.filter((van) => van.technicianId).length;
  const filteredBookings = data.bookings.filter((booking) =>
    (!bookingBranch || booking.branchId === bookingBranch) &&
    (bookingFilter === 'all' ||
      bookingFilter === 'todo' && booking.status === 'requested' ||
      bookingFilter === 'upcoming' && ['requested', 'confirmed'].includes(booking.status) ||
      bookingFilter === 'done' && ['completed', 'cancelled'].includes(booking.status)));
  const filteredMovements = data.movements.filter((movement) => ledgerFilter === 'all' || movement.reason === ledgerFilter);
  const filteredParts = data.parts.filter((part) => !stockQuery.trim() ||
    part.name.toLowerCase().includes(stockQuery.trim().toLowerCase()) || part.sku.toLowerCase().includes(stockQuery.trim().toLowerCase()));
  const stockTotal = data.stock.reduce((sum, item) => sum + item.onHand, 0);
  const todayMovements = data.movements.filter((movement) => new Date(movement.occurredAt).toDateString() === currentDay).length;

  const dutyControls = staffDuty ? (
    <>
      <Section title="Ca điều phối" footer={`${staffDuty.techniciansOnDuty} kỹ thuật viên · ${staffDuty.dispatchersOnDuty} điều phối đang trong ca`}>
        <Row label={staffDuty.me.onDutySince ? `Bạn đang trong ca từ ${when(staffDuty.me.onDutySince)}` : 'Bạn đang hết ca'}>
          <Button label={staffDuty.me.onDutySince ? 'Hết ca' : 'Vào ca'} tone={staffDuty.me.onDutySince ? 'tinted' : 'primary'} busy={busy}
            onPress={() => void runAction(() => staffDuty.me.onDutySince ? api.endDuty() : api.startDispatchDuty())} />
        </Row>
        {staffDuty.techniciansOnDuty === 0 ? <View style={{ padding: 14 }}>
          <Notice tone="warn">{overdueJobs ? `${overdueJobs} yêu cầu đang chờ quá 15 phút. ` : ''}{staffDuty.hotline ? `Không có kỹ thuật viên trong ca; gọi hotline ${staffDuty.hotline}.` : 'Không có kỹ thuật viên trong ca và chưa cấu hình hotline.'}</Notice>
        </View> : null}
      </Section>
      <View style={{ marginTop: 8 }}><Notice tone="warn">Thông báo đẩy chưa được nối vào app native; cảnh báo gara cập nhật khi app đang mở.</Notice></View>
    </>
  ) : null;

  const sosPanel = data.sos.length ? (
    <Section title={`Cảnh báo SOS · ${data.sos.length}`}>
      {data.sos.map((alert) => <View key={alert.id}>
        <Row label={`${alert.technician.displayName}${alert.vanName ? ` · ${alert.vanName}` : ''}`} value={when(alert.createdAt)} />
        {alert.note ? <Row label="Ghi chú" value={alert.note} /> : null}
        <Row>
          <View style={{ flexDirection: 'row', gap: 8, flex: 1 }}>
            {alert.latitude != null && alert.longitude != null ? <Button label="Vị trí" tone="tinted" onPress={() => openMap(alert.latitude!, alert.longitude!)} style={{ flex: 1 }} /> : null}
            {alert.jobId ? <Button label="Mở việc" tone="tinted" onPress={() => {
              const job = jobs.find((item) => item.id === alert.jobId);
              if (job) { setQueue(openStatuses.has(job.status) ? 'open' : 'closed'); setSelectedJobId(job.id); setTab('dispatch'); }
            }} style={{ flex: 1 }} /> : null}
            <Button label="Đã xử lý" busy={busy} onPress={() => void resolveSos(alert)} style={{ flex: 1 }} />
          </View>
        </Row>
      </View>)}
    </Section>
  ) : null;

  const jobPanel = (job: Job) => {
    const quote = job.currentQuote;
    const assigned = job.status === 'requested' || job.status === 'assigned';
    const active = openStatuses.has(job.status);
    const jobVan = job.rescueVehicle ?? data.vans.find((van) => van.technicianId === job.technician?.id) ?? null;
    return <>
      <Section title="Chi tiết việc">
        <Row label={`${job.vehicle.plateNumber} · ${job.vehicle.manufacturer} ${job.vehicle.model}`} value={statusNames[job.status]} />
        <Row label="Vấn đề" value={PROBLEM_LABEL[job.problem] ?? job.problem} />
        <Row label="Gửi lúc" value={`${when(job.createdAt)} · ${Math.max(0, Math.floor((currentTime - new Date(job.createdAt).getTime()) / 60000))} phút trước`} />
        <Row label="Ước tính" value={`${money(job.estimateVnd)}${job.afterHours ? ' · ngoài giờ' : ''}`} />
        {job.latitude != null && job.longitude != null ? <Row label="Vị trí khách" value="Mở bản đồ" onPress={() => openMap(job.latitude!, job.longitude!)} chevron /> : <Row label="Vị trí khách" value="Không chia sẻ" />}
        {job.branch ? <Row label="Kéo về" value={job.branch.name} /> : null}
        {job.technician ? <Row label="Kỹ thuật viên" value={job.technician.displayName} /> : null}
        {jobVan ? <Row label="Xe cứu hộ" value={`${jobVan.name} · ${jobVan.latitude != null && jobVan.longitude != null ? 'Có vị trí mới nhất' : 'Chưa báo vị trí'}${job.etaMinutes ? ` · tới sau khoảng ${job.etaMinutes} phút` : ''}`}
          onPress={jobVan.latitude != null && jobVan.longitude != null ? () => openMap(jobVan.latitude!, jobVan.longitude!) : undefined} /> : null}
        {job.diagnosis ? <>
          <Row label="Chẩn đoán" value={`${CATEGORY_LABEL[job.diagnosis.category]} · ${RESOLUTION_LABEL[job.diagnosis.resolution]}`} />
          <Row label="Ghi chú kỹ thuật" value={`${job.diagnosis.note}${job.diagnosis.safetyNote ? ` · An toàn: ${job.diagnosis.safetyNote}` : ''}`} />
          {job.diagnosis.plateConfirmed === false ? <Row label="Cảnh báo" value="Biển số xe không khớp" /> : null}
        </> : null}
        <Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, flex: 1 }}>
            {assigned ? <Button label={candidateLoading ? 'Đang tải...' : 'Chọn kỹ thuật viên đang trực'} tone="tinted" disabled={candidateLoading} onPress={() => void openAssign(job)} /> : null}
            {active ? <Button label="Hủy yêu cầu" tone="destructive" disabled={busy} onPress={() => cancelJob(job)} /> : null}
          </View>
        </Row>
      </Section>
      {quote ? <Section title={`Báo giá v${quote.version} · ${quoteNames[quote.status] ?? quote.status}`}>
        {quote.lines.map((line, index) =>         <Row key={`${quote.id}:${index}`} label={`${LINE_LABEL[line.kind] ?? line.kind}: ${line.title} × ${line.quantity}`} value={money(line.quantity * line.unitPriceVnd)} />)}
        <Row label="Tổng báo giá" value={money(quote.totalVnd)} />
        {quote.note ? <Row label="Ghi chú KTV" value={quote.note} /> : null}
        {quote.decisionNote ? <Row label="Ghi chú quyết định" value={quote.decisionNote} /> : null}
        {user.role !== 'warehouse' && job.status === 'quote_review' ? <Row>
          <View style={{ flexDirection: 'row', gap: 8, flex: 1 }}>
            <Button label="Gửi khách duyệt" disabled={busy} onPress={() => showNote({ kind: 'quoteReview', id: job.id, approve: true })} style={{ flex: 1 }} />
            <Button label="Trả lại KTV" tone="destructive" disabled={busy} onPress={() => showNote({ kind: 'quoteReview', id: job.id, approve: false })} style={{ flex: 1 }} />
          </View>
        </Row> : null}
        {user.role !== 'warehouse' && job.status === 'quote_sent' ? <Row>
          <View style={{ flexDirection: 'row', gap: 8, flex: 1 }}>
            <Button label="Khách đồng ý qua điện thoại" tone="tinted" disabled={busy} onPress={() => showNote({ kind: 'quoteDecision', id: job.id, approve: true })} style={{ flex: 1 }} />
            <Button label="Khách từ chối" tone="destructive" disabled={busy} onPress={() => showNote({ kind: 'quoteDecision', id: job.id, approve: false })} style={{ flex: 1 }} />
          </View>
        </Row> : null}
      </Section> : null}
      {job.status === 'awaiting_acceptance' && user.role !== 'warehouse' ? <Section title="Nghiệm thu">
        <Row><View style={{ flexDirection: 'row', gap: 8, flex: 1 }}>
          <Button label="Nghiệm thu thay khách" disabled={busy} onPress={() => showNote({ kind: 'acceptance', id: job.id, accept: true })} style={{ flex: 1 }} />
          <Button label="Khách báo chưa ổn" tone="destructive" disabled={busy} onPress={() => showNote({ kind: 'acceptance', id: job.id, accept: false })} style={{ flex: 1 }} />
        </View></Row>
      </Section> : null}
      {job.amountDueVnd || job.payments.length ? <Section title={`Thu tiền · ${job.paymentStatus === 'paid' ? 'Đã thanh toán' : job.paymentStatus === 'pending' ? 'Chờ đối soát' : job.paymentStatus}`}>
        <Row label="Phải thu" value={money(job.amountDueVnd)} />
        {job.payments.map((payment) => <View key={payment.id}>
          <Row label={`${payment.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} · ${when(payment.recordedAt)}${payment.reference ? ` · ${payment.reference}` : ''}`}
            value={`${money(payment.amountVnd)}${payment.confirmedAt ? ' · Đã đối soát' : ' · Chờ đối soát'}`} />
          {!payment.confirmedAt && user.role === 'admin' ? <Row><Button label="Đối soát khoản thu" busy={busy} tone="tinted" onPress={() => void runAction(async () => {
            await api.confirmPayment(payment.id);
            const refreshed = await api.job(job.id);
            setData((current) => ({ ...current, jobs: current.jobs.map((item) => item.id === job.id ? refreshed : item) }));
            await api.adminAudit().then((audit) => setData((current) => ({ ...current, audit })));
          })} /></Row> : null}
        </View>)}
      </Section> : null}
      {job.parts.length ? <Section title="Phụ tùng đã dùng">
        {job.parts.map((part) => <Row key={part.id}>
          <Text style={{ fontSize: 20 }}>{part.icon}</Text>
          <Text style={[t.body, { color: c.label, flex: 1 }]}>{part.name} · {part.sku} × {part.quantity}</Text>
          <Text style={[t.body, { color: c.secondary }]}>{money(part.totalVnd)}</Text>
        </Row>)}
        <Row label="Cộng" value={money(job.partsTotalVnd)} />
      </Section> : null}
      {job.photos.length ? <Section title="Ảnh hiện trường">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12 }}>
          {job.photos.map((photo) => <View key={photo.id} style={{ width: 126, gap: 4 }}>
            <Image source={photoSource(job.id, photo.id)} accessibilityLabel={`Ảnh ${photo.stage}`} style={{ width: 126, height: 96, borderRadius: 8, backgroundColor: c.field }} resizeMode="cover" />
            <Text style={[t.footnote, { color: c.secondary }]}>{photo.stage === 'before' ? 'Hiện trạng' : photo.stage === 'after' ? 'Sau xử lý' : 'Hiện trường'} · {when(photo.createdAt)}</Text>
          </View>)}
        </View>
      </Section> : null}
      <Section title="Dòng thời gian">
        {job.events.length ? job.events.map((event, index) => <Row key={`${event.occurredAt}:${index}`} label={`${when(event.occurredAt)} · ${statusNames[event.status] ?? event.status}`} value={event.note || undefined} />)
          : <Row label="Chưa có sự kiện" />}
      </Section>
    </>;
  };

  const bookingRows = filteredBookings.map((booking) => <View key={booking.id}>
    <Row label={`${when(booking.startsAt)} · ${booking.code}`} value={booking.status === 'requested' ? 'Chờ xác nhận' : bookingNames[booking.status]} />
    <Row label={`${booking.vehicle.plateNumber} · ${booking.vehicle.manufacturer} ${booking.vehicle.model}`}
      value={booking.owner.displayName || booking.owner.email || 'Khách'}
      onPress={() => void openVehicle(booking.vehicleId, booking.vehicle.plateNumber)} chevron />
    <Row label={booking.packageTitle} value={`${booking.branchName} · ${money(booking.priceVnd)}`} />
    {booking.status === 'requested' ? <Row><Button label="Xác nhận lịch" busy={busy} onPress={() => updateBooking(booking, 'confirmed')} /></Row> : null}
    {booking.status === 'confirmed' ? <Row><Button label="Ghi hoàn tất" tone="tinted" busy={busy} onPress={() => updateBooking(booking, 'completed')} /></Row> : null}
    {booking.status === 'requested' || booking.status === 'confirmed' ? <Row><Button label="Hủy lịch hẹn" tone="destructive" disabled={busy} onPress={() => updateBooking(booking, 'cancelled')} /></Row> : null}
  </View>);

  const vehicleDetail = vehicleRecords ? (() => {
    const vehicle = vehicleRecords.vehicle;
    const jobsForVehicle = jobs.filter((job) => job.vehicleId === vehicle.id);
    const bookingsForVehicle = data.bookings.filter((booking) => booking.vehicleId === vehicle.id);
    return <>
      <Section title="Hồ sơ xe">
        <Row label={`${vehicle.plateNumber} · ${vehicle.manufacturer} ${vehicle.model} ${vehicle.modelYear}`} value={`${vehicle.odometer.toLocaleString('vi-VN')} km`} />
        <Row label="Chủ xe" value={`${vehicle.owner.displayName || 'Khách'} · ${vehicle.owner.email ?? ''}`} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 10 }}>
          {([
            ['quotes', 'Báo giá'], ['service', 'Bảo dưỡng'], ['costs', 'Chi phí'], ['history', 'Hoạt động'], ['rescue', 'Cứu hộ & lịch'],
          ] as [VehicleTab, string][]).map(([key, title]) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: vehicleTab === key }}
            onPress={() => setVehicleTab(key)} style={{ backgroundColor: vehicleTab === key ? c.tintFill : c.field, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18 }}>
            <Text style={[t.footnote, { color: vehicleTab === key ? '#fff' : c.label, fontWeight: '600' }]}>{title}</Text>
          </Pressable>)}
        </View>
      </Section>
      {vehicleTab === 'quotes' ? <>
        <Section title="Báo giá hiện có">
          {vehicleRecords.proposals.length ? vehicleRecords.proposals.map((proposal) => <View key={proposal.id}>
            <Row label={`${proposal.component} · ${severityNames[proposal.severity]}`} value={decisionNames[proposal.decision]} />
            <Row label={`${proposal.condition} · ${when(proposal.createdAt)}`} />
            <Row label="Khuyến nghị" value={proposal.recommendation} />
            {proposal.lines.map((line) => <Row key={line.id} label={`${line.title} · ${proposalLineNames[line.kind]} × ${line.quantity}`} value={money(line.totalVnd)} />)}
            <Row label="Tổng" value={money(proposal.totalVnd)} />
          </View>) : <Row label="Chưa có báo giá." />}
        </Section>
        <Section title="Lập báo giá mới">
          <Field label="Bộ phận" value={quoteDraft.component} onChangeText={(component) => setQuoteDraft({ ...quoteDraft, component })} maxLength={100} placeholder="Ví dụ: Má phanh trước" />
          <Field label="Tình trạng" value={quoteDraft.condition} onChangeText={(condition) => setQuoteDraft({ ...quoteDraft, condition })} maxLength={200} placeholder="Ví dụ: Mòn còn 2 mm" />
          <Text style={[t.footnote, { color: c.secondary, marginHorizontal: 16, marginTop: 8 }]}>Mức độ</Text>
          {([['good', 'Tốt'], ['monitor', 'Theo dõi'], ['attention', 'Cần chú ý'], ['critical', 'Nguy cấp']] as const).map(([value, label]) =>
            <Row key={value} label={label} value={quoteDraft.severity === value ? 'Đã chọn' : undefined} onPress={() => setQuoteDraft({ ...quoteDraft, severity: value })} />)}
          <Field label="Khuyến nghị" value={quoteDraft.recommendation} onChangeText={(recommendation) => setQuoteDraft({ ...quoteDraft, recommendation })} maxLength={500} multiline placeholder="Ví dụ: Thay trong tuần này" />
          {quoteDraft.lines.map((line, index) => <View key={`line:${index}`} style={{ paddingHorizontal: 14, paddingTop: 8 }}>
            <Text style={[t.headline, { color: c.label, marginBottom: 8 }]}>Dòng {index + 1}</Text>
            <Field label="Tên hạng mục" value={line.title} onChangeText={(title) => setQuoteDraft({ ...quoteDraft, lines: quoteDraft.lines.map((item, i) => i === index ? { ...item, title } : item) })} maxLength={100} />
            {([['part', 'Phụ tùng'], ['labor', 'Công thợ'], ['serviceFee', 'Phí dịch vụ'], ['tax', 'Thuế']] as const).map(([kind, title]) =>
              <Row key={kind} label={title} value={line.kind === kind ? 'Đã chọn' : undefined} onPress={() => setQuoteDraft({ ...quoteDraft, lines: quoteDraft.lines.map((item, i) => i === index ? { ...item, kind } : item) })} />)}
            <Field label="Số lượng" value={String(line.quantity)} onChangeText={(quantity) => setQuoteDraft({ ...quoteDraft, lines: quoteDraft.lines.map((item, i) => i === index ? { ...item, quantity: Number(quantity) } : item) })} keyboardType="number-pad" />
            <Field label="Đơn giá (VND)" value={String(line.unitPriceVnd || '')} onChangeText={(unitPriceVnd) => setQuoteDraft({ ...quoteDraft, lines: quoteDraft.lines.map((item, i) => i === index ? { ...item, unitPriceVnd: Number(unitPriceVnd) } : item) })} keyboardType="number-pad" />
          </View>)}
          {quoteDraft.lines.length < 20 ? <Row><Button label="Thêm dòng báo giá" tone="tinted" onPress={() => setQuoteDraft({ ...quoteDraft, lines: [...quoteDraft.lines, { title: '', kind: 'part', quantity: 1, unitPriceVnd: 0 }] })} /></Row> : null}
          <Row><Button label="Gửi báo giá cho khách" busy={busy} onPress={() => void saveProposal()} /></Row>
        </Section>
      </> : null}
      {vehicleTab === 'service' ? <>
        <Section title="Lịch sử bảo dưỡng">
          {vehicleRecords.maintenance.length ? vehicleRecords.maintenance.map((record) => <View key={record.id}>
            <Row label={`${when(record.performedAt)} · ${record.title}`} value={`${record.odometer.toLocaleString('vi-VN')} km`} />
            <Row label={`Chu kỳ ${record.intervalDays} ngày / ${record.intervalKm.toLocaleString('vi-VN')} km`} value={record.costVnd ? money(record.costVnd) : '—'} />
          </View>) : <Row label="Chưa có lần bảo dưỡng nào." />}
        </Section>
        <Section title="Ghi bảo dưỡng gara vừa làm">
          <Field label="Hạng mục" value={maintenanceDraft.title} onChangeText={(title) => setMaintenanceDraft({ ...maintenanceDraft, title })} maxLength={100} placeholder="Ví dụ: Thay dầu máy" />
          <Field label="Ngày làm (YYYY-MM-DD)" value={maintenanceDraft.date} onChangeText={(date) => setMaintenanceDraft({ ...maintenanceDraft, date })} />
          <Field label="ODO (km)" value={maintenanceDraft.odometer} onChangeText={(odometer) => setMaintenanceDraft({ ...maintenanceDraft, odometer })} keyboardType="number-pad" placeholder={`${vehicle.odometer}`} />
          <Field label="Chu kỳ (ngày)" value={maintenanceDraft.intervalDays} onChangeText={(intervalDays) => setMaintenanceDraft({ ...maintenanceDraft, intervalDays })} keyboardType="number-pad" />
          <Field label="Chu kỳ (km)" value={maintenanceDraft.intervalKm} onChangeText={(intervalKm) => setMaintenanceDraft({ ...maintenanceDraft, intervalKm })} keyboardType="number-pad" />
          <Field label="Chi phí (VND, không bắt buộc)" value={maintenanceDraft.costVnd} onChangeText={(costVnd) => setMaintenanceDraft({ ...maintenanceDraft, costVnd })} keyboardType="number-pad" />
          <Row><Button label="Lưu bảo dưỡng" busy={busy} onPress={() => void saveMaintenance()} /></Row>
        </Section>
      </> : null}
      {vehicleTab === 'costs' ? <Section title="Chi phí">
        {vehicleRecords.expenses.length ? <>
          {vehicleRecords.expenses.map((expense) => <Row key={expense.id} label={`${when(expense.spentAt)} · ${expense.title}`} value={money(expense.amountVnd)} />)}
          <Row label="Tổng chi phí" value={money(vehicleRecords.expenses.reduce((sum, expense) => sum + expense.amountVnd, 0))} />
        </> : <Row label="Chưa có chi phí." />}
      </Section> : null}
      {vehicleTab === 'history' ? <Section title="Hoạt động">
        {vehicleRecords.activities.length ? vehicleRecords.activities.map((activity) => <Row key={activity.id} label={`${when(activity.occurredAt)} · ${activity.title}`} value={activity.detail ?? undefined} />) : <Row label="Chưa có hoạt động." />}
      </Section> : null}
      {vehicleTab === 'rescue' ? <>
        <Section title="Cứu hộ">
          {jobsForVehicle.length ? jobsForVehicle.map((job) => <Row key={job.id} label={`${job.vehicle.plateNumber} · ${when(job.createdAt)} · ${job.technician?.displayName ?? 'Chưa giao'}`}
            value={`${statusNames[job.status]} · ${money(job.estimateVnd)}`} onPress={() => { setQueue(openStatuses.has(job.status) ? 'open' : 'closed'); setSelectedJobId(job.id); setTab('dispatch'); }} chevron />) : <Row label="Không có cứu hộ trong dữ liệu gần đây." />}
        </Section>
        <Section title="Lịch hẹn">
          {bookingsForVehicle.length ? bookingsForVehicle.map((booking) => <Row key={booking.id} label={`${when(booking.startsAt)} · ${booking.packageTitle}`} value={bookingNames[booking.status]} />) : <Row label="Chưa có lịch hẹn." />}
        </Section>
      </> : null}
    </>;
  })() : null;

  return (
    <Screen>
      <NavBar action="Cài đặt" onAction={onSettings} />
      <LargeTitle>iVehicle Gara</LargeTitle>
      <Text style={[t.subhead, { color: c.secondary, marginTop: 4 }]}>{roleTitle[user.role]} · {user.displayName || user.email}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12 }}>
        {error ? <Pill text="Có lỗi đồng bộ" tone="danger" /> : null}
        <Button label="Làm mới" tone="tinted" busy={loading || busy} onPress={refresh} />
      </View>
      {lastUpdated ? <Text style={[t.footnote, { color: c.secondary, marginTop: 6 }]}>Cập nhật lần cuối: {when(lastUpdated.toISOString())}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16, marginBottom: 8 }}>
        {tabs.map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: activeTab === id }}
          onPress={() => handleTabAction(id)}
          style={{ backgroundColor: activeTab === id ? c.tintFill : c.surface, paddingVertical: 10, paddingHorizontal: 13, borderRadius: 18 }}>
          <Text style={[t.footnote, { color: activeTab === id ? '#fff' : c.label, fontWeight: '600' }]}>{label}</Text>
        </Pressable>)}
      </View>
      <ErrorText text={error} />
      {loading ? <Spinner label="Đang tải dữ liệu gara..." /> : null}

      {!loading && activeTab === 'overview' && user.role === 'admin' ? <>
        <Section title="Tổng quan">
          <Row label="Tài khoản gara" value={`${data.users.length} · ${data.users.filter((account) => account.role === 'staff').length} điều phối · ${data.users.filter((account) => account.role === 'warehouse').length} kho · ${technicianCount} KTV`} />
          <Row label="Việc đang mở" value={`${openCount} · ${jobs.filter((job) => job.status === 'requested').length} chờ giao`} />
          <Row label="Hoàn tất hôm nay" value={String(completedToday)} />
          <Row label="Xe đang chạy ca" value={`${staffedVans}/${data.vans.length}`} />
        </Section>
        <Section title="Giờ hoạt động garage" footer="Lịch lưu trong cơ sở dữ liệu và được dùng cho định tuyến cứu hộ, đặt lịch bảo dưỡng.">
          {data.branches.map((branch) => <Row key={branch.id} label={branch.name}
            value={`${branch.hoursLabel ?? 'Xem lịch'} · Chỉnh sửa`}
            onPress={() => { setError(null); setSheet({ kind: 'branchHours', branch }); }} chevron />)}
        </Section>
        <Section title="Tài khoản gara">
          <Row><Button label="Thêm tài khoản" onPress={() => { setInviteDraft({ email: '', displayName: '', role: 'technician' }); setSheet({ kind: 'invite' }); }} /></Row>
          {inviteResult ? <View style={{ padding: 14, gap: 5 }}>
            <Text style={[t.headline, { color: c.label }]}>Mã đăng nhập mới · {inviteResult.email} · {roleTitle[inviteResult.role]}</Text>
            <Text selectable style={[t.title, { color: c.tint, letterSpacing: 2 }]}>{inviteResult.code}</Text>
            <Text style={[t.footnote, { color: c.secondary }]}>Mã dùng một lần, hết hạn {when(inviteResult.expiresAt)}. Gửi riêng cho người nhận; nhấn giữ mã để sao chép.</Text>
            <Button label="Ẩn mã" tone="tinted" onPress={() => setInviteResult(null)} />
          </View> : null}
          {data.users.map((account) => <View key={account.id}>
            <Row label={`${account.displayName || 'Chưa đặt tên'} · ${account.email ?? ''}`} value={roleTitle[account.role]} />
            {account.id !== user.id ? <Row>
              <View style={{ flexDirection: 'row', gap: 8, flex: 1 }}>
                <Button label="Cấp lại mã / đổi vai trò" tone="tinted" onPress={() => { setRoleDraft(account.role as Exclude<Role, 'customer'>); setSheet({ kind: 'rerole', account }); }} style={{ flex: 1 }} />
                <Button label="Thu hồi" tone="destructive" disabled={busy} onPress={() => Alert.alert('Thu hồi tài khoản?', account.email ?? '', [
                  { text: 'Giữ lại', style: 'cancel' },
                  { text: 'Thu hồi', style: 'destructive', onPress: () => void runAction(() => api.revokeUser(account.id)) },
                ])} style={{ flex: 1 }} />
              </View>
            </Row> : <Row label="Tài khoản của bạn" value="Không thể tự thay đổi" />}
          </View>)}
        </Section>
        <Section title="Nhật ký thao tác">
          {data.audit.length ? data.audit.map((entry) => <View key={entry.id}>
            <Row label={`${auditNames[entry.action] ?? entry.action}${entry.target ? ` · ${entry.target}` : ''}`} value={entry.actor ?? 'Không rõ'} />
            {entry.detail ? <Row label={entry.detail} value={when(entry.occurredAt)} /> : <Row label={when(entry.occurredAt)} />}
          </View>) : <Row label="Chưa có thao tác nào được ghi." />}
        </Section>
        <Section title="Quyền theo vai trò" footer="Máy chủ kiểm tra quyền ở từng API; bảng này chỉ tóm tắt quyền hiện hành.">
          {permissions.map(([what, staff, warehouse, technician, admin]) => <View key={what} style={{ gap: 10, paddingHorizontal: 14, paddingVertical: 12 }}>
            <Text style={[t.headline, { color: c.label, flexShrink: 1 }]}>{what}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 10 }}>
              {([
                ['Điều phối', staff], ['Kho', warehouse], ['KTV', technician], ['Quản trị', admin],
              ] as const).map(([role, access]) => (
                <View key={role} style={{ flexBasis: compactPermissions ? '47%' : '23%', flexGrow: 1, minWidth: compactPermissions ? 120 : 112, gap: 2 }}>
                  <Text style={[t.footnote, { color: c.secondary }]}>{role}</Text>
                  <Text style={[t.subhead, { color: access === 'Có' ? c.green : access === 'Không' ? c.label : c.tint, fontWeight: '600', flexShrink: 1 }]}>{access}</Text>
                </View>
              ))}
            </View>
          </View>)}
        </Section>
      </> : null}

      {!loading && activeTab === 'dispatch' && isDispatch ? <>
        {dutyControls}
        {sosPanel}
        <Section title="Hàng đợi cứu hộ">
          <Segmented options={[['open', `Đang mở · ${jobs.filter((job) => openStatuses.has(job.status)).length}`], ['waiting', `Chờ giao · ${jobs.filter((job) => job.status === 'requested').length}`], ['closed', 'Đã đóng']] as const}
            value={queue} onChange={setQueue} />
          {queue === 'waiting' && overdueJobs ? <Notice tone="warn">{overdueJobs} yêu cầu đã chờ điều phối quá 15 phút.</Notice> : null}
          {queueJobs.length ? queueJobs.map((job) => <Row key={job.id}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: selectedJob?.id === job.id }} onPress={() => setSelectedJobId(job.id)}
              style={{ flex: 1, paddingVertical: 10, gap: 5 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[t.headline, { color: c.label, flex: 1 }]}>{job.vehicle.plateNumber} · {job.vehicle.manufacturer} {job.vehicle.model}</Text>
                <Pill text={statusNames[job.status]} tone={job.status === 'requested' || job.status === 'quote_review' ? 'warn' : job.status === 'unresolved' ? 'danger' : 'mute'} />
              </View>
              <Text style={[t.footnote, { color: c.secondary }]}>{PROBLEM_LABEL[job.problem] ?? job.problem} · {money(job.estimateVnd)} · {job.technician?.displayName ?? 'Chưa giao'} · {when(job.createdAt)}</Text>
            </Pressable>
          </Row>) : <Row label={queue === 'closed' ? 'Chưa có việc đã đóng.' : 'Không có yêu cầu nào đang chờ.'} />}
        </Section>
        <Section title={`Bản đồ · ${data.vans.filter((van) => van.latitude != null).length}/${data.vans.length} xe có vị trí`}>
          <View style={{ padding: 12 }}>
            <MapBoard data={data} selectedJobId={selectedJob?.id ?? null} onSelectJob={(id) => { setSelectedJobId(id); setQueue('open'); }}
              onOpenMap={openMap} />
          </View>
        </Section>
        {selectedJob ? jobPanel(selectedJob) : <Section title="Chi tiết việc"><Row label="Chọn một việc trong hàng đợi hoặc bản đồ." /></Section>}
      </> : null}

      {!loading && activeTab === 'bookings' && isDispatch ? <>
        <Section title="Lịch hẹn dịch vụ">
          <Segmented options={[['todo', `Chờ xác nhận · ${data.bookings.filter((booking) => booking.status === 'requested').length}`], ['upcoming', 'Sắp tới'], ['done', 'Đã xử lý'], ['all', 'Tất cả']] as const}
            value={bookingFilter} onChange={setBookingFilter} />
          <Text style={[t.footnote, { color: c.secondary, paddingHorizontal: 14 }]}>Lọc chi nhánh</Text>
          <Row label="Mọi chi nhánh" value={!bookingBranch ? 'Đang chọn' : undefined} onPress={() => setBookingBranch('')} />
          {data.branches.map((branch) => <Row key={branch.id} label={branch.name} value={bookingBranch === branch.id ? 'Đang chọn' : undefined} onPress={() => setBookingBranch(branch.id)} />)}
          {bookingRows.length ? bookingRows : <Row label="Không có lịch hẹn theo bộ lọc này." />}
        </Section>
      </> : null}

      {!loading && activeTab === 'customers' && isDispatch ? <>
        <Section title="Khách & xe">
          <Field label="Tìm biển số, email hoặc tên khách" value={vehicleQuery} onChangeText={setVehicleQuery} autoCapitalize="none" returnKeyType="search" onSubmitEditing={searchVehicles} />
          <Row><Button label="Tìm xe" tone="tinted" onPress={searchVehicles} /></Row>
          {data.vehicles.length ? data.vehicles.map((vehicle) => <Row key={vehicle.id}
            label={`${vehicle.plateNumber} · ${vehicle.manufacturer} ${vehicle.model} ${vehicle.modelYear}`}
            value={`${vehicle.owner.displayName || vehicle.owner.email || 'Khách'} · ${vehicle.vehicleType === 'car' ? 'Ô tô' : vehicle.vehicleType === 'motorcycle' ? 'Xe máy' : 'Xe máy điện'}`}
            onPress={() => void openVehicle(vehicle.id)} chevron />) : <Row label={searchTerm ? 'Không tìm thấy xe.' : 'Chưa có xe khách trong hồ sơ.'} />}
        </Section>
        {vehicleDetail ?? <Section title="Hồ sơ xe"><Row label="Chọn một xe để xem lịch sử, báo giá và thông tin cứu hộ." /></Section>}
      </> : null}

      {!loading && activeTab === 'fleet' && isDispatch ? <>
        {dutyControls}
        {sosPanel}
        <Section title={`Đội xe cứu hộ · ${data.vans.length}`}>
          <Row><Button label="Thêm xe cứu hộ" onPress={() => { setVanDraft({ name: '', plateNumber: '' }); setSheet({ kind: 'van' }); }} /></Row>
          {data.vans.length ? data.vans.map((van) => {
            const assignedJob = jobs.find((job) => job.technician?.id === van.technicianId && busyStatuses.has(job.status));
            return <View key={van.id}>
              <Row label={`${van.name} · ${van.plateNumber}`} value={van.technicianId ? van.technicianName || 'Đang có KTV' : 'Xe trống'} />
              {van.technicianId ? <Row label="Đang lái" value={van.technicianName ?? 'Kỹ thuật viên'} /> : null}
              {van.latitude != null && van.longitude != null ? <Row label="Vị trí gần nhất" value={van.locatedAt ? when(van.locatedAt) : 'Đã báo vị trí'} onPress={() => openMap(van.latitude!, van.longitude!)} chevron /> : <Row label="Vị trí" value="Chưa báo vị trí" />}
              {assignedJob ? <Row label="Việc hiện tại" value={`${assignedJob.vehicle.plateNumber} · ${statusNames[assignedJob.status]}`} onPress={() => { setSelectedJobId(assignedJob.id); setQueue('open'); setTab('dispatch'); }} chevron /> : null}
              {user.role === 'admin' && van.technicianId ? <Row><Button label="Buộc kết thúc ca KTV" tone="destructive" disabled={busy} onPress={() => Alert.alert('Kết thúc ca kỹ thuật viên?', 'Xe sẽ trở về trạng thái trống. Việc đang mở được giữ lại để điều phối xử lý.', [
                { text: 'Hủy', style: 'cancel' },
                { text: 'Kết thúc ca', style: 'destructive', onPress: () => void runAction(() => api.endUserDuty(van.technicianId!)) },
              ])} /></Row> : null}
            </View>;
          }) : <Row label="Chưa có xe cứu hộ. Thêm xe để kỹ thuật viên chọn khi vào ca." />}
        </Section>
      </> : null}

      {!loading && activeTab === 'stock' && isWarehouse ? <>
        <Section title="Tồn kho">
          <Row label="Mã vật tư cứu hộ" value={String(data.parts.length)} />
          <Row label="Tổng tồn" value={`${stockTotal.toLocaleString('vi-VN')} đơn vị`} />
          <Row label="Chỗ sắp hết hàng" value={String(lowStock.length)} />
          <Row label="Giao dịch hôm nay" value={String(todayMovements)} />
          <Field label="Tìm vật tư theo tên hoặc SKU" value={stockQuery} onChangeText={setStockQuery} autoCapitalize="none" />
          <Row><Button label="Thêm vật tư cứu hộ" tone="tinted" onPress={() => { setPartDraft({ name: '', unitPrice: '' }); setSheet({ kind: 'part' }); }} /></Row>
          {filteredParts.length ? filteredParts.map((part) => {
            const counts = locations.map(([location]) => ({ location, count: onHand(part.id, location) }));
            return <View key={part.id}>
              <Row onPress={() => setSheet({ kind: 'partQr', part })} chevron>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <Text style={{ fontSize: 24 }}>{part.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[t.body, { color: c.label }]}>{part.name}</Text>
                    <Text style={[t.footnote, { color: c.secondary }]}>{part.categoryLabel} · {part.sku} · {money(part.unitPriceVnd)}</Text>
                  </View>
                  <Text style={[t.footnote, { color: c.secondary }]}>{counts.reduce((sum, item) => sum + item.count, 0)} đơn vị</Text>
                </View>
              </Row>
              {counts.map(({ location, count }) => <Row key={`${part.id}:${location}`} label={locationName(location)} value={`${count}${count > 0 && count <= (location.startsWith('van:') ? 1 : 3) ? ' · Sắp hết' : ''}`} />)}
            </View>;
          }) : <Row label={data.parts.length ? 'Không có vật tư khớp.' : 'Chưa có vật tư. Tạo mã ở mục Nhập & chuyển.'} />}
        </Section>
        <Section title={`Cần bổ sung · ${lowStock.length}`} footer="Ngưỡng cảnh báo: còn ≤ 1 trên xe hoặc ≤ 3 ở chi nhánh.">
          {lowStock.length ? lowStock.map((item) => <Row key={`${item.part.id}:${item.location}`} label={`${item.part.name} · ${locationName(item.location)} · còn ${item.onHand}`}
            value="Bổ sung" onPress={() => openRefill(item)} chevron />) : <Row label="Đủ hàng; không có vị trí nào sắp hết." />}
        </Section>
        <Section title="Giao dịch gần đây">
          {data.movements.slice(0, 30).length ? data.movements.slice(0, 30).map((movement) => <Row key={movement.id}
            label={`${movement.part.name} · ${locationName(movement.location)}`}
            value={`${movement.quantity > 0 ? '+' : ''}${movement.quantity} · ${when(movement.occurredAt)}`} />) : <Row label="Chưa có giao dịch kho." />}
        </Section>
      </> : null}

      {!loading && activeTab === 'move' && isWarehouse ? <>
        <Section title="Ghi sổ kho">
          <Segmented options={[['receive', 'Nhập hàng'], ['transfer', 'Chuyển kho'], ['writeOff', 'Xuất hủy']] as const} value={moveKind} onChange={setMoveKind} />
          {data.parts.length ? <>
            <Text style={[t.footnote, { color: c.secondary, paddingHorizontal: 14 }]}>Phụ tùng</Text>
            {data.parts.map((part) => <Row key={part.id} onPress={() => setMoveDraft({ ...moveDraft, partId: part.id })}>
              <Text style={{ fontSize: 20 }}>{part.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[t.body, { color: c.label }]}>{part.name} · {part.sku}</Text>
                <Text style={[t.footnote, { color: c.secondary }]}>{part.categoryLabel}</Text>
              </View>
              {moveDraft.partId === part.id ? <Text style={[t.footnote, { color: c.tint }]}>Đang chọn</Text> : null}
            </Row>)}
            {moveKind !== 'receive' ? <>
              <Text style={[t.footnote, { color: c.secondary, paddingHorizontal: 14, marginTop: 10 }]}>Lấy từ</Text>
              {locations.map(([location]) => <Row key={`from:${location}`} label={locationName(location)} value={moveDraft.from === location ? 'Đang chọn' : undefined}
                onPress={() => setMoveDraft({ ...moveDraft, from: location })} />)}
            </> : null}
            {moveKind !== 'writeOff' ? <>
              <Text style={[t.footnote, { color: c.secondary, paddingHorizontal: 14, marginTop: 10 }]}>Chuyển đến</Text>
              {locations.map(([location]) => <Row key={`to:${location}`} label={locationName(location)} value={moveDraft.to === location ? 'Đang chọn' : undefined}
                onPress={() => setMoveDraft({ ...moveDraft, to: location })} />)}
            </> : null}
            <Field label="Số lượng" value={moveDraft.quantity} onChangeText={(quantity) => setMoveDraft({ ...moveDraft, quantity })} keyboardType="number-pad" />
            <Field label={moveKind === 'writeOff' ? 'Lý do xuất hủy (bắt buộc)' : 'Ghi chú'} value={moveDraft.note} onChangeText={(note) => setMoveDraft({ ...moveDraft, note })} maxLength={500} placeholder={moveKind === 'writeOff' ? 'Hỏng, hết hạn, thất lạc…' : 'Số phiếu nhập, nhà cung cấp…'} />
            {moveDraft.partId ? <Row label="Tồn trước giao dịch" value={moveKind === 'receive' ? `${locationName(moveDraft.to || 'nơi nhận')} sẽ nhận ${moveDraft.quantity}` : `${locationName(moveDraft.from)}: ${onHand(moveDraft.partId, moveDraft.from)} đơn vị`} /> : null}
            <Row><Button label={moveKind === 'receive' ? 'Ghi nhập kho' : moveKind === 'transfer' ? 'Ghi chuyển kho' : 'Ghi xuất hủy'} busy={busy} onPress={() => void submitMovement()} /></Row>
          </> : <>
            <Row label="Chưa có vật tư cứu hộ." />
            <Row><Button label="Thêm vật tư" onPress={() => { setPartDraft({ name: '', unitPrice: '' }); setSheet({ kind: 'part' }); }} /></Row>
          </>}
        </Section>
        <Section title="Thêm vật tư cứu hộ">
          <Row><Button label="Tạo vật tư mới" tone="tinted" onPress={() => { setPartDraft({ name: '', unitPrice: '' }); setSheet({ kind: 'part' }); }} /></Row>
        </Section>
      </> : null}

      {!loading && activeTab === 'ledger' && isWarehouse ? <>
        <Section title="Sổ kho · 200 giao dịch gần nhất">
          <Segmented options={[
            ['all', 'Tất cả'], ['receive', 'Nhập'], ['transfer', 'Chuyển'], ['writeOff', 'Xuất hủy'], ['consume', 'Dùng'], ['return', 'Hoàn'],
          ] as const} value={ledgerFilter} onChange={setLedgerFilter} />
          {filteredMovements.length ? filteredMovements.map((movement) => <View key={movement.id}>
            <Row label={`${when(movement.occurredAt)} · ${movement.part.name} (${movement.part.sku})`} value={`${movement.quantity > 0 ? '+' : '−'}${Math.abs(movement.quantity)}`} />
            <Row label={`${locationName(movement.location)} · ${movementNames[movement.reason] ?? movement.reason}`} value={movement.actor ?? ''} />
            {movement.note ? <Row label="Ghi chú" value={movement.note} /> : null}
          </View>) : <Row label="Chưa có giao dịch phù hợp. Mỗi lần nhập, chuyển, xuất, dùng hoặc hoàn hàng được ghi tại đây." />}
        </Section>
      </> : null}

      {sheet?.kind === 'assign' ? <Sheet title={`Giao ${sheet.job.vehicle.plateNumber}`} onClose={() => setSheet(null)}>
        <ErrorText text={error} />
        {candidates.length ? candidates.map((candidate) => {
          const canAssign = candidate.openJobs === 0;
          return <Row key={candidate.id} label={`${candidate.displayName}${candidate.vehicle ? ` · ${candidate.vehicle.name} ${candidate.vehicle.plateNumber}` : ' · Chưa chọn xe'}`}
            value={`${candidate.openJobs} việc · ${candidate.distanceKm == null ? 'chưa có vị trí' : `${candidate.distanceKm} km`}${candidate.locationStale ? ' · vị trí cũ' : ''}`}
            onPress={canAssign && !busy ? () => void runAction(() => api.assignJob(sheet.job.id, candidate.id, assignNote.trim())) : undefined} chevron={canAssign} />;
        }) : <Row label="Không có kỹ thuật viên đang trực phù hợp." />}
        {candidates.length ? <Field label="Ghi chú cho kỹ thuật viên (không bắt buộc)" value={assignNote} onChangeText={setAssignNote} maxLength={500} multiline /> : null}
      </Sheet> : null}
      {sheet?.kind === 'note' ? <Sheet title={sheet.action.kind === 'cancelJob' ? 'Lý do hủy cứu hộ' : sheet.action.kind === 'quoteReview' ? (sheet.action.approve ? 'Ghi chú gửi khách' : 'Lý do trả lại KTV') : sheet.action.kind === 'quoteDecision' ? 'Căn cứ quyết định thay khách' : sheet.action.kind === 'acceptance' ? 'Ghi nhận nghiệm thu' : sheet.action.kind === 'resolveSos' ? 'Ghi chú xử lý SOS' : 'Lý do hủy lịch'} onClose={() => setSheet(null)}>
        <ErrorText text={error} />
        <Field label={sheet.action.kind === 'quoteDecision' || sheet.action.kind === 'acceptance' ? 'Căn cứ (bắt buộc)' : 'Ghi chú'} value={noteDraft} onChangeText={setNoteDraft} maxLength={500} multiline numberOfLines={4} placeholder="Nhập nội dung để lưu vào hồ sơ..." />
        <Button label="Lưu và xác nhận" busy={busy} tone={sheet.action.kind === 'cancelJob' || sheet.action.kind === 'cancelBooking' ? 'destructive' : 'primary'} onPress={() => void submitNote()} />
      </Sheet> : null}
      {sheet?.kind === 'invite' ? <Sheet title="Mời tài khoản gara" onClose={() => setSheet(null)}>
        <ErrorText text={error} />
        <Field label="Email" value={inviteDraft.email} onChangeText={(email) => setInviteDraft({ ...inviteDraft, email })} keyboardType="email-address" autoCapitalize="none" maxLength={200} />
        <Field label="Tên hiển thị (không bắt buộc)" value={inviteDraft.displayName} onChangeText={(displayName) => setInviteDraft({ ...inviteDraft, displayName })} maxLength={100} />
        {(['technician', 'staff', 'warehouse', 'admin'] as const).map((role) => <Row key={role} label={roleTitle[role]} value={inviteDraft.role === role ? 'Đang chọn' : undefined}
          onPress={() => setInviteDraft({ ...inviteDraft, role })} />)}
        <Button label="Tạo tài khoản và mã đăng nhập" busy={busy} onPress={() => void createAccount()} />
      </Sheet> : null}
      {sheet?.kind === 'rerole' ? <Sheet title={`Cấp lại mã · ${sheet.account.email ?? ''}`} onClose={() => setSheet(null)}>
        <ErrorText text={error} />
        <Text style={[t.subhead, { color: c.secondary, marginBottom: 10 }]}>Chọn vai trò mới hoặc giữ nguyên để cấp lại mã đăng nhập.</Text>
        {(['technician', 'staff', 'warehouse', 'admin'] as const).map((role) => <Row key={role} label={roleTitle[role]} value={roleDraft === role ? 'Đang chọn' : undefined}
          onPress={() => setRoleDraft(role)} />)}
        <Button label="Cấp mã một lần" busy={busy} onPress={() => void createAccount(sheet.account)} />
      </Sheet> : null}
      {sheet?.kind === 'part' ? <Sheet title="Tạo vật tư cứu hộ" onClose={() => setSheet(null)}>
        <ErrorText text={error} />
        <Text style={[t.footnote, { color: c.secondary, marginHorizontal: 4, marginBottom: 10 }]}>Nhập tên và giá; hệ thống tự phân loại, sinh SKU và tạo QR.</Text>
        <Field label="Tên vật tư cứu hộ" value={partDraft.name} onChangeText={(name) => setPartDraft({ ...partDraft, name })} maxLength={100} />
        <Field label="Đơn giá (VND)" value={partDraft.unitPrice} onChangeText={(unitPrice) => setPartDraft({ ...partDraft, unitPrice })} keyboardType="number-pad" />
        <Button label="Tạo vật tư & mã QR" busy={busy} onPress={() => void createPart()} />
      </Sheet> : null}
      {sheet?.kind === 'partQr' ? <Sheet title={`${sheet.part.icon} ${sheet.part.name}`} onClose={() => setSheet(null)}>
        <View style={{ alignItems: 'center', padding: 18, backgroundColor: '#ffffff', borderRadius: 16, marginBottom: 14 }}>
          <QRCode value={sheet.part.qrValue} size={190} />
        </View>
        <Row label="Nhóm tự động" value={sheet.part.categoryLabel} />
        <Row label="SKU tự sinh" value={sheet.part.sku} />
        <Row label="Định danh QR" value={sheet.part.qrValue} />
        <Text style={[t.footnote, { color: c.secondary, marginTop: 10, marginHorizontal: 4 }]}>Có thể lưu hoặc in mã này để dán lên vật tư. QR chứa định danh nội bộ iVehicle.</Text>
      </Sheet> : null}
      {sheet?.kind === 'van' ? <Sheet title="Thêm xe cứu hộ" onClose={() => setSheet(null)}>
        <ErrorText text={error} />
        <Field label="Tên xe" value={vanDraft.name} onChangeText={(name) => setVanDraft({ ...vanDraft, name })} maxLength={100} placeholder="Ví dụ: Xe kéo 02" />
        <Field label="Biển số" value={vanDraft.plateNumber} onChangeText={(plateNumber) => setVanDraft({ ...vanDraft, plateNumber })} autoCapitalize="characters" maxLength={20} placeholder="Ví dụ: 51C-123.45" />
        <Button label="Thêm xe" busy={busy} onPress={() => void createVan()} />
      </Sheet> : null}
      {sheet?.kind === 'branchHours' ? <BranchHoursEditor branch={sheet.branch} busy={busy} error={error}
        onClose={() => setSheet(null)}
        onSave={(weeklyHours) => void runAction(() => api.updateBranchHours(sheet.branch.id, weeklyHours))} /> : null}
    </Screen>
  );
}

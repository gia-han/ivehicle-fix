import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import type { Booking, Branch, Job, Role, ServicePackage, User, Vehicle } from '../types';
import { bookingHoursForBranch, hoursLabelForDate } from '../branchHours';
import { currentPositionResult } from '../tracking';
import { c, t } from '../theme';
import { Button, ErrorText, Field, LargeTitle, NavBar, Notice, Pill, Row, Screen, Section, Sheet, Spinner } from '../ui';

type Props = { user: User; onSettings: () => void };
type Tab = 'home' | 'vehicles' | 'rescue' | 'bookings';
type VehicleDraft = {
  plateNumber: string; manufacturer: string; model: string; modelYear: string; odometer: string;
  vehicleType: Vehicle['vehicleType']; propulsionType: Vehicle['propulsionType']; carSegment: NonNullable<Vehicle['carSegment']>;
};

const problems: { id: Job['problem']; title: string }[] = [
  { id: 'wontStart', title: 'Xe không khởi động' }, { id: 'battery', title: 'Ắc quy' },
  { id: 'flatTire', title: 'Lốp xịt' }, { id: 'outOfFuel', title: 'Hết nhiên liệu' },
  { id: 'evDepleted', title: 'Hết pin EV' }, { id: 'accident', title: 'Tai nạn' },
  { id: 'towing', title: 'Kéo xe' }, { id: 'locked', title: 'Khóa xe' }, { id: 'other', title: 'Khác' },
];
const statusNames: Record<Job['status'], string> = {
  requested: 'Đã tiếp nhận', assigned: 'Đã giao kỹ thuật viên', en_route: 'Kỹ thuật viên đang tới',
  on_site: 'Đã tới nơi', quote_review: 'Đang duyệt báo giá', quote_sent: 'Chờ bạn duyệt giá',
  in_progress: 'Đang xử lý', awaiting_acceptance: 'Chờ bạn nghiệm thu', completed: 'Hoàn tất',
  unresolved: 'Chưa xử lý được', cancelled: 'Đã hủy',
};
const vnd = (amount: number) => `${amount.toLocaleString('vi-VN')} đ`;
const localDate = (dayOffset = 0) => new Date(Date.now() + 7 * 60 * 60 * 1000 + dayOffset * 86_400_000).toISOString().slice(0, 10);
const roleTitle: Record<Role, string> = { customer: 'Khách hàng', staff: 'Điều phối', warehouse: 'Kho', technician: 'Kỹ thuật viên', admin: 'Quản trị' };
const loadCustomerData = () => Promise.all([api.vehicles(), api.jobs(), api.bookings()]);

export function CustomerWorkspace({ user, onSettings }: Props) {
  const [tab, setTab] = useState<Tab>('home');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rescueLocationSource, setRescueLocationSource] = useState<'gps' | 'demo' | null>(null);
  const [vehicleSheet, setVehicleSheet] = useState(false);
  const [bookingSheet, setBookingSheet] = useState(false);
  const [vehicleDraft, setVehicleDraft] = useState<VehicleDraft>({
    plateNumber: '', manufacturer: '', model: '', modelYear: String(new Date().getFullYear()), odometer: '0',
    vehicleType: 'car', propulsionType: 'gasoline', carSegment: 'ab',
  });
  const [selectedVehicle, setSelectedVehicle] = useState('');
  const [selectedProblem, setSelectedProblem] = useState<Job['problem']>('battery');
  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedPackage, setSelectedPackage] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [bookingDate, setBookingDate] = useState(localDate(1));
  const [bookingHour, setBookingHour] = useState('09');

  const refresh = useCallback(async () => {
    try {
      const [nextVehicles, nextJobs, nextBookings] = await loadCustomerData();
      setVehicles(nextVehicles); setJobs(nextJobs); setBookings(nextBookings);
      setSelectedVehicle((current) => nextVehicles.some((v) => v.id === current) ? current : nextVehicles[0]?.id ?? '');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được dữ liệu tài khoản');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    loadCustomerData().then(([nextVehicles, nextJobs, nextBookings]) => {
      if (active) {
        setVehicles(nextVehicles); setJobs(nextJobs); setBookings(nextBookings);
        setSelectedVehicle(nextVehicles[0]?.id ?? '');
      }
    }).catch((e: unknown) => {
      if (active) setError(e instanceof ApiError ? e.message : 'Không tải được dữ liệu tài khoản');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const saveVehicle = async () => {
    const year = Number(vehicleDraft.modelYear), odometer = Number(vehicleDraft.odometer);
    if (!vehicleDraft.plateNumber.trim() || !vehicleDraft.manufacturer.trim() || !vehicleDraft.model.trim()
      || !Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1
      || !Number.isInteger(odometer) || odometer < 0) {
      setError('Kiểm tra biển số, hãng xe, mẫu xe, năm sản xuất và ODO.');
      return;
    }
    setBusy(true); setError(null);
    try {
      await api.createVehicle({
        plateNumber: vehicleDraft.plateNumber.trim(), manufacturer: vehicleDraft.manufacturer.trim(),
        model: vehicleDraft.model.trim(), modelYear: year, odometer,
        vehicleType: vehicleDraft.vehicleType, propulsionType: vehicleDraft.propulsionType,
        carSegment: vehicleDraft.vehicleType === 'car' ? vehicleDraft.carSegment : null,
      });
      setVehicleSheet(false); await refresh();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không thêm được xe'); }
    finally { setBusy(false); }
  };

  const openBooking = async () => {
    const vehicle = vehicles.find((v) => v.id === selectedVehicle);
    if (!vehicle) { setError('Thêm hoặc chọn xe trước khi đặt lịch.'); return; }
    setBusy(true); setError(null);
    try {
      const [nextPackages, nextBranches] = await Promise.all([api.catalogPackages(vehicle.serviceClass), api.catalogBranches()]);
      setPackages(nextPackages); setBranches(nextBranches);
      setSelectedPackage(nextPackages[0]?.id ?? ''); setSelectedBranch(nextBranches[0]?.id ?? '');
      const nextDate = localDate(1);
      const firstHour = bookingHoursForBranch(nextBranches[0], nextDate)[0] ?? 9;
      setBookingDate(nextDate); setBookingHour(String(firstHour).padStart(2, '0')); setBookingSheet(true);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được lịch dịch vụ'); }
    finally { setBusy(false); }
  };

  const createBooking = async () => {
    const vehicle = vehicles.find((v) => v.id === selectedVehicle);
    const hour = Number(bookingHour);
    const branch = branches.find((item) => item.id === selectedBranch);
    const startsAt = new Date(`${bookingDate}T${String(hour).padStart(2, '0')}:00:00+07:00`);
    const [year, month, day] = bookingDate.split('-').map(Number);
    const calendarDate = new Date(Date.UTC(year, month - 1, day));
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(bookingDate)
      && calendarDate.getUTCFullYear() === year && calendarDate.getUTCMonth() === month - 1 && calendarDate.getUTCDate() === day;
    const now = Date.now();
    if (!vehicle || !selectedPackage || !branch || !validDate
      || !Number.isInteger(hour) || !bookingHoursForBranch(branch, bookingDate).includes(hour)
      || !Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= now || startsAt.getTime() > now + 30 * 86_400_000) {
      setError('Chọn xe, gói dịch vụ, chi nhánh và giờ hợp lệ.');
      return;
    }
    setBusy(true); setError(null);
    try {
      await api.createBooking({
        vehicleId: vehicle.id, packageId: selectedPackage, branchId: selectedBranch,
        startsAt: startsAt.toISOString(),
      });
      setBookingSheet(false); setTab('bookings'); await refresh();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không đặt được lịch'); }
    finally { setBusy(false); }
  };

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); await refresh(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không thực hiện được thao tác'); }
    finally { setBusy(false); }
  };

  const requestRescue = async () => {
    if (!selectedVehicle) return;
    setBusy(true); setError(null);
    try {
      const position = await currentPositionResult();
      if (!position.coords) throw new Error(position.message);
      setRescueLocationSource(position.source);
      await api.requestRescue(selectedVehicle, selectedProblem, position.coords);
      await refresh();
    } catch (e) { setError(e instanceof ApiError || e instanceof Error ? e.message : 'Không gửi được yêu cầu cứu hộ'); }
    finally { setBusy(false); }
  };

  const tabs: [Tab, string][] = [['home', 'Tổng quan'], ['vehicles', 'Xe'], ['rescue', 'Cứu hộ'], ['bookings', 'Lịch hẹn']];
  const activeBranch = branches.find((branch) => branch.id === selectedBranch);
  const bookingHours = bookingHoursForBranch(activeBranch, bookingDate);
  const propulsionOptions: [Vehicle['propulsionType'], string][] = vehicleDraft.vehicleType === 'car'
    ? [['gasoline', 'Xăng'], ['diesel', 'Dầu diesel'], ['hybrid', 'Hybrid'], ['electric', 'Điện']]
    : vehicleDraft.vehicleType === 'motorcycle'
      ? [['gasoline', 'Xăng'], ['electric', 'Điện']]
      : [['electric', 'Điện']];
  const jobRow = (job: Job) => (
    <View key={job.id} style={{ padding: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={[t.headline, { color: c.label, flex: 1 }]}>{job.vehicle.plateNumber} · {problems.find((p) => p.id === job.problem)?.title ?? job.problem}</Text>
        <Pill text={statusNames[job.status]} tone={job.status === 'completed' ? 'ok' : job.status === 'cancelled' ? 'danger' : 'warn'} />
      </View>
      <Text style={[t.subhead, { color: c.secondary }]}>Ước tính {vnd(job.estimateVnd)}{job.technician ? ` · ${job.technician.displayName}` : ''}</Text>
      {job.garageRouting === 'no_open_garage' ? <Notice tone="warn">Chưa có gara đang mở gần vị trí. Điều phối sẽ liên hệ bạn để thống nhất phương án kéo xe.</Notice> : null}
      {job.garageRouting === 'location_missing' ? <Notice tone="warn">Chưa đủ GPS để tìm gara đang mở. Vui lòng liên hệ điều phối để xác nhận vị trí.</Notice> : null}
      {job.status === 'quote_sent' ? <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Duyệt báo giá" disabled={busy} onPress={() => void act(() => api.decideQuote(job.id, true))} style={{ flex: 1 }} />
        <Button label="Từ chối" tone="destructive" disabled={busy} onPress={() => Alert.alert('Từ chối báo giá?', 'Kỹ thuật viên sẽ nhận được quyết định của bạn.', [
          { text: 'Giữ lại', style: 'cancel' }, { text: 'Từ chối', style: 'destructive', onPress: () => { void act(() => api.decideQuote(job.id, false)); } },
        ])} style={{ flex: 1 }} />
      </View> : null}
      {job.status === 'awaiting_acceptance' ? <Button label="Nghiệm thu hoàn tất" disabled={busy} onPress={() => Alert.alert('Xác nhận nghiệm thu?', 'Xác nhận dịch vụ đã hoàn tất.', [
        { text: 'Chưa', style: 'cancel' }, { text: 'Xác nhận', onPress: () => { void act(() => api.acceptWork(job.id, true)); } },
      ])} /> : null}
      {job.status === 'completed' && !job.review ? <Button label="Đánh giá 5 sao" tone="tinted" disabled={busy} onPress={() => void act(() => api.reviewJob(job.id, 5))} /> : null}
    </View>
  );

  return (
    <Screen>
      <NavBar action="Cài đặt" onAction={onSettings} />
      <LargeTitle>iVehicle</LargeTitle>
      <Text style={[t.subhead, { color: c.secondary, marginTop: 4, marginBottom: 16 }]}>{roleTitle[user.role]} · {user.displayName || user.email}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {tabs.map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)}
          style={{ backgroundColor: tab === id ? c.tintFill : c.surface, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18 }}>
          <Text style={[t.footnote, { color: tab === id ? '#fff' : c.label, fontWeight: '600' }]}>{label}</Text>
        </Pressable>)}
      </View>
      <ErrorText text={error} />
      {loading ? <Spinner label="Đang tải dữ liệu..." /> : null}
      {!loading && tab === 'home' ? <>
        <Section title="Phương tiện" footer={vehicles.length ? 'Dữ liệu xe được đồng bộ với tài khoản của bạn.' : 'Thêm xe để đặt lịch dịch vụ hoặc gọi cứu hộ.'}>
          {vehicles.length ? vehicles.slice(0, 3).map((vehicle) => <Row key={vehicle.id} label={`${vehicle.manufacturer} ${vehicle.model}`} value={vehicle.plateNumber} />) : <Row label="Chưa có xe" />}
          <Row><Button label="Thêm xe" tone="tinted" onPress={() => setVehicleSheet(true)} style={{ flex: 1 }} /></Row>
        </Section>
        <Section title="Cứu hộ đang hoạt động">
          {jobs.filter((job) => !['completed', 'unresolved', 'cancelled'].includes(job.status)).length
            ? jobs.filter((job) => !['completed', 'unresolved', 'cancelled'].includes(job.status)).slice(0, 3).map(jobRow)
            : <Row label="Không có yêu cầu đang mở" />}
        </Section>
        <Section title="Lịch hẹn sắp tới">
          {bookings.filter((booking) => ['requested', 'confirmed'].includes(booking.status)).slice(0, 3).map((booking) =>
            <Row key={booking.id} label={`${booking.packageTitle} · ${booking.branchName}`} value={new Date(booking.startsAt).toLocaleString('vi-VN')} />)}
          {!bookings.some((booking) => ['requested', 'confirmed'].includes(booking.status)) ? <Row label="Chưa có lịch sắp tới" /> : null}
        </Section>
      </> : null}
      {!loading && tab === 'vehicles' ? <Section title="Xe của tôi">
        {vehicles.length ? vehicles.map((vehicle) => <View key={vehicle.id}>
          <Row label={`${vehicle.manufacturer} ${vehicle.model} (${vehicle.modelYear})`} value={`${vehicle.plateNumber} · ${vehicle.odometer.toLocaleString('vi-VN')} km`} />
        </View>) : <Row label="Chưa có xe" />}
        <Row><Button label="Thêm xe" onPress={() => setVehicleSheet(true)} style={{ flex: 1 }} /></Row>
      </Section> : null}
      {!loading && tab === 'rescue' ? <>
        <Section title="Gọi cứu hộ" footer="Giá được máy chủ tính theo loại xe, sự cố, khoảng cách và khung giờ.">
          {vehicles.length ? <>
            <Text style={[t.footnote, { color: c.secondary, margin: 14, marginBottom: 4 }]}>Chọn xe</Text>
            {vehicles.map((vehicle) => <Row key={vehicle.id} label={`${vehicle.plateNumber} · ${vehicle.manufacturer} ${vehicle.model}`}
              value={selectedVehicle === vehicle.id ? 'Đã chọn' : undefined} onPress={() => setSelectedVehicle(vehicle.id)} chevron={selectedVehicle !== vehicle.id} />)}
            <Text style={[t.footnote, { color: c.secondary, margin: 14, marginBottom: 4 }]}>Chọn sự cố</Text>
            {problems.map((problem) => <Row key={problem.id} label={problem.title} value={selectedProblem === problem.id ? 'Đã chọn' : undefined}
              onPress={() => setSelectedProblem(problem.id)} chevron={selectedProblem !== problem.id} />)}
            {rescueLocationSource === 'demo' ? <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
              <Notice tone="warn">Đang dùng tọa độ ngẫu nhiên tại TP.HCM cho demo. Đây không phải vị trí GPS thật.</Notice>
            </View> : null}
            <Row><Button label="Gửi yêu cầu cứu hộ" busy={busy} disabled={!selectedVehicle} onPress={() => void requestRescue()} style={{ flex: 1 }} /></Row>
          </> : <Row label="Cần thêm xe trước khi gọi cứu hộ" onPress={() => setVehicleSheet(true)} chevron />}
        </Section>
        <Section title="Theo dõi yêu cầu">{jobs.length ? jobs.map(jobRow) : <Row label="Chưa có yêu cầu cứu hộ" />}</Section>
      </> : null}
      {!loading && tab === 'bookings' ? <>
        <Section title="Lịch bảo dưỡng">
          <Row><Button label="Đặt lịch mới" busy={busy} disabled={!vehicles.length} onPress={() => void openBooking()} style={{ flex: 1 }} /></Row>
          {bookings.length ? bookings.map((booking) => <View key={booking.id}>
            <Row label={`${booking.packageTitle} · ${booking.branchName}`} value={`${new Date(booking.startsAt).toLocaleString('vi-VN')} · ${vnd(booking.priceVnd)}`} />
            {['requested', 'confirmed'].includes(booking.status) ? <Row><Button label="Hủy lịch" tone="destructive" disabled={busy} onPress={() => Alert.alert('Hủy lịch hẹn?', booking.code, [
              { text: 'Không', style: 'cancel' }, { text: 'Hủy lịch', style: 'destructive', onPress: () => { void act(() => api.cancelBooking(booking.id)); } },
            ])} style={{ flex: 1 }} /></Row> : null}
          </View>) : <Row label="Chưa có lịch hẹn" />}
        </Section>
      </> : null}
      {vehicleSheet ? <Sheet title="Thêm xe" onClose={() => setVehicleSheet(false)}>
        <Text style={[t.footnote, { color: c.secondary, marginBottom: 8 }]}>Loại xe</Text>
        {([
          ['car', 'Ô tô'], ['motorcycle', 'Xe máy'], ['electric', 'Xe máy điện'],
        ] as const).map(([vehicleType, label]) => <Row key={vehicleType} label={label}
          value={vehicleDraft.vehicleType === vehicleType ? 'Đã chọn' : undefined}
          onPress={() => setVehicleDraft({
            ...vehicleDraft, vehicleType,
            propulsionType: vehicleType === 'electric' || (vehicleType === 'motorcycle' && ['diesel', 'hybrid'].includes(vehicleDraft.propulsionType))
              ? vehicleType === 'electric' ? 'electric' : 'gasoline'
              : vehicleDraft.propulsionType,
          })} />)}
        <Text style={[t.footnote, { color: c.secondary, marginTop: 12, marginBottom: 8 }]}>Nhiên liệu / động cơ</Text>
        {propulsionOptions.map(([propulsionType, label]) => <Row key={propulsionType}
          label={label}
          value={vehicleDraft.propulsionType === propulsionType ? 'Đã chọn' : undefined}
          onPress={() => setVehicleDraft({ ...vehicleDraft, propulsionType })} />)}
        {vehicleDraft.vehicleType === 'car' ? <>
          <Text style={[t.footnote, { color: c.secondary, marginTop: 12, marginBottom: 8 }]}>Phân khúc ô tô</Text>
          {([['ab', 'Hạng A–B'], ['cd', 'Hạng C–D'], ['suv', 'SUV / xe sang']] as const).map(([carSegment, label]) => <Row key={carSegment} label={label}
            value={vehicleDraft.carSegment === carSegment ? 'Đã chọn' : undefined} onPress={() => setVehicleDraft({ ...vehicleDraft, carSegment })} />)}
        </> : null}
        <Field label="Biển số" value={vehicleDraft.plateNumber} onChangeText={(plateNumber) => setVehicleDraft({ ...vehicleDraft, plateNumber })} autoCapitalize="characters" />
        <Field label="Hãng xe" value={vehicleDraft.manufacturer} onChangeText={(manufacturer) => setVehicleDraft({ ...vehicleDraft, manufacturer })} />
        <Field label="Mẫu xe" value={vehicleDraft.model} onChangeText={(model) => setVehicleDraft({ ...vehicleDraft, model })} />
        <Field label="Năm sản xuất" value={vehicleDraft.modelYear} onChangeText={(modelYear) => setVehicleDraft({ ...vehicleDraft, modelYear })} keyboardType="number-pad" />
        <Field label="Số km hiện tại" value={vehicleDraft.odometer} onChangeText={(odometer) => setVehicleDraft({ ...vehicleDraft, odometer })} keyboardType="number-pad" />
        <Button label="Lưu xe" busy={busy} onPress={() => void saveVehicle()} />
      </Sheet> : null}
      {bookingSheet ? <Sheet title="Đặt lịch bảo dưỡng" onClose={() => setBookingSheet(false)}>
        <Text style={[t.footnote, { color: c.secondary, marginBottom: 8 }]}>Gói dịch vụ</Text>
        {packages.map((pkg) => <Row key={pkg.id}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: selectedPackage === pkg.id }} onPress={() => setSelectedPackage(pkg.id)}
            style={{ flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 6 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[t.body, { color: c.label, fontWeight: '600' }]}>{pkg.title}</Text>
              <Text style={[t.footnote, { color: c.secondary }]}>{pkg.detail}</Text>
            </View>
            <Text style={[t.subhead, { color: selectedPackage === pkg.id ? c.tint : c.label }]}>{vnd(pkg.priceVnd)}</Text>
          </Pressable>
        </Row>)}
        <Text style={[t.footnote, { color: c.secondary, marginTop: 12, marginBottom: 8 }]}>Chi nhánh</Text>
        {branches.map((branch) => <Row key={branch.id} label={branch.name}
          value={`${hoursLabelForDate(branch.weeklyHours, bookingDate)} · ${branch.address}`} onPress={() => {
            setSelectedBranch(branch.id);
            const available = bookingHoursForBranch(branch, bookingDate);
            setBookingHour(String(available.includes(Number(bookingHour)) ? Number(bookingHour) : available[0] ?? 9).padStart(2, '0'));
          }} />)}
        <Field label="Ngày (YYYY-MM-DD)" value={bookingDate} onChangeText={setBookingDate} autoCapitalize="none" />
        <Text style={[t.footnote, { color: c.secondary, marginBottom: 8 }]}>Giờ bắt đầu</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {bookingHours.map((hour) => <Pressable key={hour} accessibilityRole="button" accessibilityState={{ selected: bookingHour === String(hour).padStart(2, '0') }}
              onPress={() => setBookingHour(String(hour).padStart(2, '0'))} style={{ backgroundColor: bookingHour === String(hour).padStart(2, '0') ? c.tintFill : c.field, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={[t.footnote, { color: bookingHour === String(hour).padStart(2, '0') ? '#fff' : c.label }]}>{String(hour).padStart(2, '0')}:00</Text>
            </Pressable>)}
          {!bookingHours.length ? <Text style={[t.footnote, { color: c.secondary }]}>Chi nhánh đóng cửa hoặc ngày chưa hợp lệ.</Text> : null}
        </View>
        <Button label="Xác nhận đặt lịch" busy={busy} onPress={() => void createBooking()} />
      </Sheet> : null}
    </Screen>
  );
}

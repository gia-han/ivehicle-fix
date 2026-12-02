import type { AuditEntry, Booking, Branch, Coords, DiagnosisCategory, Duty, GarageActivity, GarageBooking, GarageDutyOverview, GarageExpense, GarageInvite, GarageMaintenance, GarageSosAlert, GarageVehicle, Job, Part, PhotoStage, QuoteLine, RepairProposal, RepairProposalInput, Resolution, Role, ServicePackage, StockItem, StockMovement, User, Van, Vehicle, WeeklyHours } from './types';

import { BASE, configProblem } from './config';

export { BASE };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let token: string | null = null;
let onUnauthorized: () => void = () => {};
export const setToken = (t: string | null) => { token = t; };
export const setOnUnauthorized = (fn: () => void) => { onUnauthorized = fn; };
export const authHeaders = (): Record<string, string> => (token ? { authorization: `Bearer ${token}` } : {});

async function request<T>(method: string, path: string, body?: unknown, raw?: { body: Blob; contentType: string }): Promise<T> {
  // Không gửi thông tin đăng nhập qua HTTP thường ở bản phát hành.
  const problem = configProblem();
  if (problem) throw new ApiError(0, problem);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(raw ? { 'content-type': raw.contentType } : body !== undefined ? { 'content-type': 'application/json' } : {}), ...authHeaders() },
      body: raw ? raw.body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Không kết nối được máy chủ iVehicle');
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // Phiên hết hạn thì đăng xuất; riêng đăng nhập sai mã cũng trả 401 nhưng chưa có phiên nên không kích hoạt.
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, typeof json?.error === 'string' ? json.error : `Lỗi ${res.status}`);
  }
  return json as T;
}

export const api = {
  health: () => request<{ ok: boolean; devLogin: boolean }>('GET', '/health'),
  // Tài khoản gara đăng nhập bằng mã một lần do quản trị viên cấp (24 giờ, 5 lần thử).
  login: (email: string, code: string) => request<{ token: string; user: User }>('POST', '/auth/code', { email: email.trim().toLowerCase(), code: code.trim() }),
  appleLogin: (identityToken: string, displayName: string) =>
    request<{ token: string; user: User }>('POST', '/auth/apple', { identityToken, displayName }),
  // Chỉ dùng để đổi vai trò tài khoản demo; backend trả 404 khi ALLOW_DEV_LOGIN tắt.
  devLogin: (email: string, role: Role) => request<{ token: string; user: User }>('POST', '/auth/dev', { email: email.trim().toLowerCase(), role }),
  me: () => request<User>('GET', '/me'),
  registerPushDevice: (token: string, environment: 'sandbox' | 'production') =>
    request<void>('POST', '/me/devices', { token, environment }),
  unregisterPushDevice: (token: string) => request<void>('DELETE', `/me/devices/${encodeURIComponent(token)}`),
  setPhone: (phone: string) => request<User>('PATCH', '/me', { phone }),
  vehicles: () => request<Vehicle[]>('GET', '/vehicles'),
  createVehicle: (vehicle: Omit<Vehicle, 'id' | 'vin' | 'carSegment' | 'isPrimary' | 'serviceClass'> & { vin?: string; carSegment?: Vehicle['carSegment'] }) =>
    request<Vehicle>('POST', '/vehicles', vehicle),
  bookings: () => request<Booking[]>('GET', '/bookings'),
  catalogPackages: (serviceClass?: string) => request<ServicePackage[]>('GET', `/catalog/packages${serviceClass ? `?serviceClass=${encodeURIComponent(serviceClass)}` : ''}`),
  catalogBranches: () => request<Branch[]>('GET', '/catalog/branches'),
  createBooking: (booking: Pick<Booking, 'vehicleId' | 'packageId' | 'branchId' | 'startsAt'>) => request<Booking>('POST', '/bookings', booking),
  cancelBooking: (id: string) => request<Booking>('POST', `/bookings/${id}/cancel`),
  jobs: () => request<Job[]>('GET', '/rescue/requests'),
  job: (id: string) => request<Job>('GET', `/rescue/requests/${id}`),
  requestRescue: (vehicleId: string, problem: Job['problem'], coords?: Coords) =>
    request<Job>('POST', '/rescue/requests', { vehicleId, problem, ...coords }),
  cancelRescue: (id: string, note?: string) => request<Job>('POST', `/rescue/requests/${id}/cancel`, note ? { note } : {}),
  decideQuote: (id: string, approve: boolean, note?: string) => request<Job>('POST', `/rescue/requests/${id}/quote/decision`, { approve, ...(note ? { note } : {}) }),
  acceptWork: (id: string, accept: boolean, note?: string) => request<Job>('POST', `/rescue/requests/${id}/acceptance`, { accept, ...(note ? { note } : {}) }),
  reviewJob: (id: string, stars: number, comment?: string) => request<Job>('POST', `/rescue/requests/${id}/review`, { stars, ...(comment ? { comment } : {}) }),
  accept: (id: string, at?: Coords) => request<Job>('POST', `/rescue/requests/${id}/accept`, { ...at }),
  // Sau khi từ chối, ca không còn là của mình: máy chủ chỉ trả { id, status }.
  decline: (id: string, reason: string) => request<{ id: string; status: string }>('POST', `/rescue/requests/${id}/decline`, { reason }),
  // Dưới 100 m thì không cần lý do; xa hơn phải có `note` (máy chủ kiểm tra lại).
  arrive: (id: string, at: Coords | null, note?: string) => request<Job>('POST', `/rescue/requests/${id}/status`, { status: 'on_site', ...at, ...(note ? { note } : {}) }),
  diagnose: (id: string, d: { category: DiagnosisCategory; note: string; safetyNote: string; plateConfirmed: boolean; resolution: Resolution }) => request<Job>('POST', `/rescue/requests/${id}/diagnosis`, d),
  quote: (id: string, lines: QuoteLine[], note?: string) => request<Job>('POST', `/rescue/requests/${id}/quote`, { lines, ...(note ? { note } : {}) }),
  unresolved: (id: string, reason: string, at?: Coords) => request<Job>('POST', `/rescue/requests/${id}/unresolved`, { reason, ...at }),
  addPart: (id: string, partId: string, quantity: number) => request<Job>('POST', `/rescue/requests/${id}/parts`, { partId, quantity }),
  returnPart: (id: string, partId: string, quantity: number) => request<Job>('POST', `/rescue/requests/${id}/parts/return`, { partId, quantity }),
  result: (id: string, note: string, at?: Coords) => request<Job>('POST', `/rescue/requests/${id}/result`, { note, ...at }),
  payment: (id: string, method: 'cash' | 'transfer', amountVnd: number, reference?: string) => request<Job>('POST', `/rescue/requests/${id}/payments`, { method, amountVnd, ...(reference ? { reference } : {}) }),
  uploadPhoto: (id: string, blob: Blob, contentType: string, stage: PhotoStage) => request<Job>('POST', `/rescue/requests/${id}/photos?stage=${stage}`, undefined, { body: blob, contentType }),
  sos: (at: Coords | null, note?: string) => request<{ id: string }>('POST', '/rescue-vehicles/mine/sos', { ...at, ...(note ? { note } : {}) }),
  stock: () => request<StockItem[]>('GET', '/stock'),
  parts: () => request<Part[]>('GET', '/parts'),
  stockMovements: () => request<StockMovement[]>('GET', '/stock/movements'),
  allVans: () => request<Van[]>('GET', '/rescue-vehicles'),
  createRescueVehicle: (name: string, plateNumber: string) => request<Van>('POST', '/rescue-vehicles', { name, plateNumber }),
  technicians: () => request<User[]>('GET', '/staff/technicians'),
  jobCandidates: (id: string) => request<{ id: string; displayName: string; onDutySince: string | null; openJobs: number; distanceKm: number | null; locationStale: boolean | null; vehicle: { id: string; name: string; plateNumber: string } | null }[]>('GET', `/rescue/requests/${id}/candidates`),
  assignJob: (id: string, technicianId: string, note?: string) =>
    request<Job>('POST', `/rescue/requests/${id}/assign`, { technicianId, ...(note ? { note } : {}) }),
  reviewJobQuote: (id: string, approve: boolean, note = '') => request<Job>('POST', `/rescue/requests/${id}/quote/review`, { approve, note }),
  decideJobQuote: (id: string, approve: boolean, note: string) => request<Job>('POST', `/rescue/requests/${id}/quote/decision`, { approve, note }),
  acceptJobWork: (id: string, accept: boolean, note: string) => request<Job>('POST', `/rescue/requests/${id}/acceptance`, { accept, note }),
  confirmPayment: (id: string) => request<void>('POST', `/staff/payments/${id}/confirm`),
  staffBookings: (branchId?: string) => request<GarageBooking[]>('GET', `/staff/bookings${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`),
  updateBookingStatus: (id: string, status: 'confirmed' | 'completed' | 'cancelled', note?: string) =>
    request<Booking>('POST', `/staff/bookings/${id}/status`, { status, ...(note ? { note } : {}) }),
  searchGarageVehicles: (q = '') => request<GarageVehicle[]>('GET', `/staff/vehicles${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  garageVehicleMaintenance: (id: string) => request<GarageMaintenance[]>('GET', `/vehicles/${id}/maintenance`),
  garageVehicleExpenses: (id: string) => request<GarageExpense[]>('GET', `/vehicles/${id}/expenses`),
  garageVehicleActivities: (id: string) => request<GarageActivity[]>('GET', `/vehicles/${id}/activities`),
  garageVehicleProposals: (id: string) => request<RepairProposal[]>('GET', `/vehicles/${id}/proposals`),
  addGarageMaintenance: (id: string, record: Omit<GarageMaintenance, 'id' | 'vehicleId'>) =>
    request<GarageMaintenance>('POST', `/vehicles/${id}/maintenance`, record),
  addRepairProposal: (id: string, proposal: RepairProposalInput) =>
    request<RepairProposal>('POST', `/vehicles/${id}/proposals`, proposal),
  staffDuty: () => request<GarageDutyOverview>('GET', '/staff/duty'),
  startDispatchDuty: () => request<Duty>('POST', '/duty/start', {}),
  staffSos: () => request<GarageSosAlert[]>('GET', '/staff/sos'),
  resolveSos: (id: string, note: string) => request<void>('POST', `/staff/sos/${id}/resolve`, { note }),
  endUserDuty: (id: string) => request<void>('POST', `/admin/users/${id}/end-duty`),
  adminAudit: () => request<AuditEntry[]>('GET', '/admin/audit'),
  updateBranchHours: (branchId: string, weeklyHours: WeeklyHours) =>
    request<Branch>('PUT', `/admin/branches/${encodeURIComponent(branchId)}/hours`, { weeklyHours }),
  users: () => request<User[]>('GET', '/admin/users'),
  inviteUser: (email: string, role: Exclude<Role, 'customer'>, displayName?: string) =>
    request<GarageInvite>('POST', '/admin/users', { email: email.trim().toLowerCase(), role, ...(displayName ? { displayName: displayName.trim() } : {}) }),
  revokeUser: (id: string) => request<User>('POST', `/admin/users/${id}/revoke`, {}),
  createPart: (part: { sku?: string; name: string; unitPriceVnd: number }) => request<Part>('POST', '/parts', part),
  stockMovement: (movement: { partId: string; quantity: number; from?: string; to?: string; note?: string }) =>
    request<{ ok: boolean }>('POST', '/stock/movements', movement),
  duty: () => request<Duty>('GET', '/duty'),
  // Vào ca phải chọn một xe đang trống; máy chủ chặn nếu thợ khác vừa chọn xe đó.
  startDuty: (vehicleId: string) => request<Duty>('POST', '/duty/start', { vehicleId }),
  // Máy chủ chặn hết ca khi còn việc đang mở và trả lý do.
  endDuty: () => request<Duty>('POST', '/duty/end'),
  myVan: () => request<Van[]>('GET', '/rescue-vehicles').then((vans) => vans[0] ?? null),
  location: (latitude: number, longitude: number) => request<Van>('POST', '/rescue-vehicles/mine/location', { latitude, longitude }),
};

// Ảnh cần tiêu đề xác thực nên truyền kèm headers cho <Image source>.
export const photoSource = (jobId: string, photoId: string) => ({ uri: `${BASE}/rescue/requests/${jobId}/photos/${photoId}`, headers: authHeaders() });

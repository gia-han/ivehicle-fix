// Khớp API iVehicle đang chạy sẵn (backend/src/core.ts: toJob, toVan, toPart, toQuote, toPayment). Chỉ khai báo các trường app dùng.
export type JobStatus =
  | 'requested' | 'assigned' | 'en_route' | 'on_site' | 'quote_review' | 'quote_sent'
  | 'in_progress' | 'awaiting_acceptance' | 'completed' | 'unresolved' | 'cancelled';
export type Problem = 'wontStart' | 'battery' | 'flatTire' | 'outOfFuel' | 'evDepleted' | 'accident' | 'towing' | 'locked' | 'other';
export type DiagnosisCategory = 'battery' | 'tire' | 'fuel' | 'engine' | 'electrical' | 'lockout' | 'accident' | 'other';
export type Resolution = 'repair' | 'tow' | 'garage' | 'out_of_scope';
export type QuoteLineKind = 'labor' | 'part' | 'travel' | 'towing';
export type QuoteLine = { kind: QuoteLineKind; title: string; quantity: number; unitPriceVnd: number };
export type Quote = { id: string; version: number; status: 'proposed' | 'sent' | 'approved' | 'rejected' | 'superseded'; lines: QuoteLine[]; totalVnd: number; note: string; decisionNote: string };
export type Payment = { id: string; method: 'cash' | 'transfer'; amountVnd: number; reference: string; recordedAt: string; confirmedAt: string | null };
export type PhotoStage = 'before' | 'during' | 'after';
export type GarageRouting = 'not_required' | 'selected' | 'location_missing' | 'no_open_garage';

export type UsedPart = { id: string; sku: string; name: string; quantity: number; unitPriceVnd: number; totalVnd: number; icon: string };
export type Job = {
  id: string; vehicleId: string; problem: Problem; status: JobStatus; estimateVnd: number; afterHours: boolean; distanceKm: number;
  latitude: number | null; longitude: number | null; branch: { id: string; name: string } | null; garageRouting: GarageRouting;
  vehicle: { plateNumber: string; manufacturer: string; model: string };
  technician: { id: string; displayName: string } | null;
  rescueVehicle?: { name: string; plateNumber: string; latitude: number | null; longitude: number | null; locatedAt: string | null } | null;
  etaMinutes?: number | null;
  // Số của khách: máy chủ chỉ gửi khi ca đang chạy (từ lúc được giao tới lúc khách nghiệm thu).
  customer?: { displayName: string; phone: string | null };
  parts: UsedPart[]; partsTotalVnd: number; photos: { id: string; stage: PhotoStage; createdAt: string }[];
  diagnosis: { category: DiagnosisCategory; note: string; safetyNote: string; plateConfirmed: boolean | null; resolution: Resolution } | null;
  quotes: Quote[]; currentQuote: Quote | null;
  amountDueVnd: number; paidVnd: number; paymentStatus: 'none' | 'pending' | 'paid' | 'over'; payments: Payment[];
  createdAt: string; updatedAt: string; events: { status: JobStatus; note: string; occurredAt: string; latitude?: number | null; longitude?: number | null }[];
  review?: { stars: number; comment?: string; createdAt?: string } | null;
};

export type Role = 'customer' | 'staff' | 'warehouse' | 'technician' | 'admin';
export type User = { id: string; email: string | null; displayName: string; role: Role; phone?: string };
export type Vehicle = {
  id: string; plateNumber: string; vin: string; manufacturer: string; model: string; modelYear: number;
  vehicleType: 'car' | 'motorcycle' | 'electric'; propulsionType: 'gasoline' | 'diesel' | 'hybrid' | 'electric';
  carSegment: 'ab' | 'cd' | 'suv' | null; odometer: number; isPrimary: boolean; serviceClass: string;
};
export type ServicePackage = { id: string; title: string; detail: string; priceVnd: number; serviceClass: string };
export type OpeningInterval = [number, number];
export type WeeklyHours = OpeningInterval[][];
export type Branch = {
  id: string; name: string; address: string; openingHour: number; closingHour: number;
  latitude: number; longitude: number; weeklyHours: WeeklyHours; hoursLabel?: string;
};
export type Booking = {
  id: string; code: string; vehicleId: string; packageId: string; branchId: string; startsAt: string;
  priceVnd: number; status: 'requested' | 'confirmed' | 'completed' | 'cancelled'; packageTitle: string; branchName: string; createdAt?: string;
};
export type GarageVehicle = Vehicle & {
  owner: { id: string; displayName: string; email: string | null };
};
export type GarageBooking = Booking & {
  vehicle: Pick<Vehicle, 'plateNumber' | 'manufacturer' | 'model'>;
  owner: { id: string; displayName: string; email: string | null };
};
export type GarageMaintenance = {
  id: string; vehicleId: string; title: string; performedAt: string; odometer: number;
  intervalDays: number; intervalKm: number; costVnd: number;
};
export type GarageExpense = { id: string; vehicleId: string; title: string; amountVnd: number; spentAt: string };
export type GarageActivity = { id: string; vehicleId: string; kind: string; title: string; detail: string | null; occurredAt: string };
export type ProposalLine = { id: string; title: string; kind: 'part' | 'labor' | 'serviceFee' | 'tax'; quantity: number; unitPriceVnd: number; totalVnd: number };
export type RepairProposal = {
  id: string; vehicleId: string; component: string; condition: string;
  severity: 'good' | 'monitor' | 'attention' | 'critical'; recommendation: string;
  decision: 'pending' | 'approved' | 'declined'; createdAt: string; decidedAt: string | null;
  lines: ProposalLine[]; totalVnd: number;
};
export type RepairProposalInput = {
  component: string; condition: string; severity: RepairProposal['severity']; recommendation: string;
  lines: { title: string; kind: ProposalLine['kind']; quantity: number; unitPriceVnd: number }[];
};
export type GarageDutyOverview = {
  me: Duty;
  techniciansOnDuty: number;
  dispatchersOnDuty: number;
  hotline: string | null;
};
export type GarageSosAlert = {
  id: string; technician: { id: string; displayName: string }; vanName: string | null; jobId: string | null;
  latitude: number | null; longitude: number | null; note: string; createdAt: string;
};
export type AuditEntry = { id: string; action: string; target: string | null; detail: string | null; actor: string | null; occurredAt: string };
export type GarageAccount = User;
export type GarageInvite = { user: GarageAccount; signInCode: string; expiresAt: string };
export type StockMovement = {
  id: string; part: Part; location: string; quantity: number; reason: string; jobId: string | null;
  note: string; actor: string | null; occurredAt: string;
};
export type Van = {
  id: string; name: string; plateNumber: string; technicianId: string | null; technicianName?: string | null;
  latitude: number | null; longitude: number | null; locatedAt?: string | null;
};
export type RescueItemCategory = 'battery' | 'tire' | 'fuel' | 'electrical' | 'towing' | 'safety' | 'tools' | 'general';
export type Part = {
  id: string; sku: string; name: string; unitPriceVnd: number; category: RescueItemCategory;
  categoryLabel: string; skuPrefix: string; icon: string; qrValue: string;
};
export type StockItem = { part: Part; location: string; onHand: number };
export type Coords = { latitude: number; longitude: number };
// Ca trực (GET /duty): null = đang hết ca. Hết ca thì kèm danh sách xe còn trống để chọn khi vào ca.
export type DutyVan = { id: string; name: string; plateNumber: string };
export type Duty = { onDutySince: string | null; vehicle: DutyVan | null; freeVehicles: DutyVan[] };

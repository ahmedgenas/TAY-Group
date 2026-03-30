
export enum UserRole {
  ADMIN = 'ADMIN',
  BRANCH_MANAGER = 'BRANCH_MANAGER',
  DISTRIBUTION = 'DISTRIBUTION',
  DELIVERY = 'DELIVERY',
  INVENTORY_MANAGER = 'INVENTORY_MANAGER',
  SHORTAGE_MANAGER = 'SHORTAGE_MANAGER',
  AREA_MANAGER = 'AREA_MANAGER',
  Manager = 'Manager'

}

export interface Role {
  id: string;
  name: string;
  baseRole: UserRole;
  permissions: string[];
  description?: string;
  isSystem?: boolean;
}

export interface User {
  id: string;
  username: string;
  password?: string;
  role: UserRole;
  roleId?: string; // Link to the dynamic Role definition
  branchId?: string;
  managedBranchIds?: string[];
  managedRegions?: string[]; // New field for region-based responsibility
  name: string;
  lastLocation?: { lat: number; lng: number; timestamp: number };
  isAvailable?: boolean;
  startLocation?: { name: string; lat: number; lng: number };
}

export interface Location {
  lat: number;
  lng: number;
}

export interface Branch {
  id: string;
  name: string;
  location: Location;
  address: string;
  region?: string; // New Field: Region/Area grouping
}

export interface Product {
  code: string;
  name: string;
  barcode: string;
  isFridge?: boolean;
  isControlled?: boolean; // New Field: Controlled by Area Manager
}

export interface Stock {
  branchId: string;
  productCode: string;
  quantity: number;
  id?: string;
}

export enum RequestStatus {
  PENDING = 'PENDING',
  AWAITING_AREA_APPROVAL = 'AWAITING_AREA_APPROVAL', // New Status
  APPROVED = 'APPROVED',
  EXPIRED = 'EXPIRED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  DISTRIBUTION = 'DISTRIBUTION',
  ASSIGNED = 'ASSIGNED',
  PICKED_UP = 'PICKED_UP',
  DELIVERED = 'DELIVERED',
  COMPLETED = 'COMPLETED'
}

export enum InventoryAuditStatus {
  PENDING = 'PENDING',
  ITEM_FOUND = 'ITEM_FOUND',
  CONFIRMED_DEFICIT = 'CONFIRMED_DEFICIT'
}

export interface TransferRequest {
  id: string;
  requesterBranchId: string;
  targetBranchId: string;
  productCode: string;
  quantity: number;
  issuedQuantity?: number;
  status: RequestStatus;
  createdAt: number;
  updatedAt?: number;
  respondedAt?: number;
  pickedUpAt?: number;
  deliveredAt?: number;
  completedAt?: number; // New Field: Explicit completion time to avoid overlap with updates
  expiresAt: number; // Strictly capped at 30 minutes from createdAt
  driverId?: string;
  issueNumber?: string;
  receiptNumber?: string;
  rejectionReason?: string;
  attemptedBranchIds: string[];
  inventoryStatus?: InventoryAuditStatus;
  inventoryNote?: string;
  archivedByRequester?: boolean;
  deleted?: boolean; // Soft delete flag
}

export interface ShortageReport {
  id: string;
  requesterBranchId: string;
  productCode: string;
  requestedQuantity: number;
  providedQuantity?: number;
  createdAt: number;
  status: 'OPEN' | 'RESOLVED';
  resolvedAt?: number;
  archivedByRequester?: boolean;
}

export interface Notification {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  timestamp: number;
}

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface SystemConfig {
    mode: 'LOCAL' | 'CLOUD';
    firebase?: FirebaseConfig;
    googleSheetsUrl?: string; // رابط ملف جوجل شيت (CSV)
    faviconUrl?: string;      // رابط أيقونة الموقع (Favicon)
    lastStockSync?: number;   // تاريخ آخر مزامنة
    isSystemPaused?: boolean; // إيقاف النظام للصيانة
}

export type StopType = 'PICKUP' | 'DELIVER';

export interface RoutePoint {
  id: string;
  taskId?: string; // Link to the original request ID
  type: StopType;
  locationName: string;
  location: { lat: number; lng: number };
  orderId: string;
  status: 'pending' | 'arrived' | 'completed';
  estimatedArrival: string;
  estimatedDeparture: string;
  actualDepartureTime?: string;
  waitTime: number;
  distanceFromPrev?: number;
  travelTimeFromPrev?: number;
  items?: {name: string, quantity: number}[];
}

export interface DriverRoute {
  driverId: string;
  driverName: string;
  startLocationName?: string;
  color: string;
  stops: RoutePoint[];
  totalDistanceKm: number;
  status: 'ok' | 'overloaded';
}

declare global {
  interface Window {
    google: any;
  }
}

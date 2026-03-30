
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useStore } from '../context/StoreContext';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend, CartesianGrid, LineChart, Line, AreaChart, Area } from 'recharts';
import { RequestStatus, UserRole, User, Branch, Product, Stock, TransferRequest, FirebaseConfig, DriverRoute, RoutePoint, Role } from '../types';
import { getAdminInsights } from '../services/geminiService';
import { getDistanceKm } from '../services/utils';
import { 
  Activity, LayoutDashboard, PackagePlus, Users, Building, Database, Save, Server, 
  Trash2, PlusCircle, Search, MapPin, Snowflake, Edit2, CheckCircle, Shield, 
  AlertCircle, FileText, ArrowUpDown, Clock, Zap, X, Key, Bike, TrendingUp, 
  TrendingDown, Timer, Calendar, UserPlus, Lock, BadgeCheck, Store, PackageSearch, 
  PackageCheck, Download, AlertTriangle, CheckSquare, Filter, ArrowRightLeft, 
  MapPinned, Gauge, Truck, Sparkles, RefreshCw, BrainCircuit, Upload, 
  FileSpreadsheet, ListChecks, Boxes, ExternalLink, Copy, Check, Timer as TimerIcon, 
  BarChart3, ChevronLeft, LocateFixed, TableProperties, ChevronUp, ChevronDown, 
  ClipboardList, PieChart as PieIcon, Link2, RotateCw, ShieldCheck, List, Map as MapIcon, Radio, History, PlayCircle, Loader2, FileUp, CheckCircle2, XCircle,
  AlertOctagon, Ban, Power, ShoppingBag, StopCircle, AlignLeft, Navigation, UserCog, Square, ScanBarcode, ShieldAlert, Package, ChevronRight, Settings, Banknote, Wallet, Info, FileClock,
  Hourglass, CloudDownload, Medal
} from 'lucide-react';
import * as XLSX from 'xlsx';
import * as L from 'leaflet';

// Import Sub-System Views
import InventoryView from './InventoryView';
import ShortageView from './ShortageView';
import AreaManagerView from './AreaManagerView';
import DistributionView from './DistributionView';
import RolesView from './RolesView';
import { OperationsAnalysis } from './OperationsAnalysis';

const AdminDashboard: React.FC = () => {
  const { 
    requests, products, branches, stocks, users, roles, systemConfig, updateSystemConfig,
    addProduct, editProduct, deleteProduct,
    addUser, 
    addRole, updateRole, deleteRole,
    addBranch, editBranch, deleteBranch, 
    updateStock, deleteStock,
    updateUser,
    bulkImportProducts, bulkImportBranches, bulkImportStock,
    syncStockFromSheets,
    cancelAllActiveRequests,
    fetchStocks,
    loadArchivedData,
    addNotification, dbError
  } = useStore();
  
  const [activeTab, setActiveTab] = useState<'overview' | 'reports' | 'users' | 'roles' | 'branches' | 'stock' | 'products' | 'settings' | 'trip_archive' | 'area' | 'shortages' | 'inventory'>(dbError === 'PERMISSION_DENIED' ? 'settings' : 'overview');
  
  // Reports Sub-Tabs
  const [reportSubView, setReportSubView] = useState<'PRODUCTS' | 'OPERATIONS' | 'ANALYSIS'>('PRODUCTS');
  const [selectedStatusDetail, setSelectedStatusDetail] = useState<RequestStatus>(RequestStatus.EXPIRED);

  // AI & Sync State
  const [insights, setInsights] = useState<string>('');
  const [isLoadingInsights, setIsLoadingInsights] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false); // Used for both Sync and Imports
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);

  // Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const productFileInputRef = useRef<HTMLInputElement>(null); 
  const stockFileInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);

  // Pagination for Stock
  const [stockPage, setStockPage] = useState(1);
  const STOCK_ITEMS_PER_PAGE = 20;

  // Search Filters
  const [productSearchTerm, setProductSearchTerm] = useState('');
  const [stockSearchTerm, setStockSearchTerm] = useState('');

  // Config States
  const [gsUrl, setGsUrl] = useState(systemConfig.googleSheetsUrl || '');

  // UI State for Forms
  const [newUser, setNewUser] = useState<Partial<User>>({ role: UserRole.BRANCH_MANAGER, username: '', password: '', name: '', branchId: '', managedBranchIds: [], managedRegions: [], startLocation: { name: 'المخزن الرئيسي', lat: 31.235, lng: 29.95 } });
  const [newBranch, setNewBranch] = useState<Partial<Branch>>({ name: '', address: '', region: '', location: { lat: 31.235, lng: 29.95 } }); 
  const [newProduct, setNewProduct] = useState<Partial<Product>>({ name: '', code: '', barcode: '', isFridge: false, isControlled: false });
  const [stockForm, setStockForm] = useState({ branchId: '', productCode: '', quantity: 0 });
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editingProductCode, setEditingProductCode] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  
  // Reports Filters
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');

  // Computed Values
  const uniqueRegions = useMemo(() => Array.from(new Set(branches.map(b => b.region).filter(r => r && r.trim() !== ''))), [branches]);

  // --- Helpers: Date Parsing & Formatting ---
  // Strong parsing to handle Firestore Timestamps, Numbers, and Strings
  const parseDate = (value: any): Date | null => {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value === 'number') return new Date(value);
    if (typeof value === 'string') {
        const d = new Date(value);
        return isNaN(d.getTime()) ? null : d;
    }
    // Handle Firestore Timestamp (has toDate method)
    if (typeof value === 'object' && typeof value.toDate === 'function') {
        return value.toDate();
    }
    // Handle serialized Timestamp {seconds, nanoseconds}
    if (typeof value === 'object' && 'seconds' in value) {
        return new Date(value.seconds * 1000);
    }
    return null;
  };

  const getMillis = (value: any): number => {
      const d = parseDate(value);
      return d ? d.getTime() : 0;
  };

  // --- Helper: Date Filter ---
  const filterByDate = (req: TransferRequest) => {
      if (!reportDateFrom && !reportDateTo) return true;
      const reqDate = parseDate(req.createdAt);
      if (!reqDate) return false;

      const start = reportDateFrom ? new Date(reportDateFrom) : null;
      const end = reportDateTo ? new Date(reportDateTo) : null;
      if (start) start.setHours(0,0,0,0);
      if (end) end.setHours(23,59,59,999);
      
      if (start && reqDate < start) return false;
      if (end && reqDate > end) return false;
      return true;
  };

  const handleLoadArchive = async () => {
      if (!reportDateFrom) {
          addNotification("يرجى تحديد تاريخ البداية على الأقل", "warning");
          return;
      }
      setIsLoadingArchive(true);
      try {
          const start = new Date(reportDateFrom).setHours(0,0,0,0);
          const end = reportDateTo ? new Date(reportDateTo).setHours(23,59,59,999) : new Date().getTime();
          await loadArchivedData(start, end);
      } catch (e) {
          console.error(e);
      } finally {
          setIsLoadingArchive(false);
      }
  };

  // ... (rest of the component logic remains the same)
  const validRequests = useMemo(() => {
      const branchIds = new Set(branches.map(b => b.id));
      const productCodes = new Set(products.map(p => p.code));
      return requests.filter(r => branchIds.has(r.requesterBranchId) && branchIds.has(r.targetBranchId) && productCodes.has(r.productCode));
  }, [requests, branches, products]);

  // --- ANALYTICS HOOKS ---
  const productStats = useMemo(() => {
      const filtered = validRequests.filter(filterByDate);
      const counts: Record<string, {name: string, requested: number, approved: number, rejected: number}> = {};
      filtered.forEach(r => {
          if (!counts[r.productCode]) {
              const p = products.find(prod => prod.code === r.productCode);
              counts[r.productCode] = { name: p?.name || r.productCode, requested: 0, approved: 0, rejected: 0 };
          }
          counts[r.productCode].requested += r.quantity;
          if (r.status === RequestStatus.COMPLETED || r.status === RequestStatus.DELIVERED || r.status === RequestStatus.PICKED_UP) {
              counts[r.productCode].approved += (r.issuedQuantity || r.quantity);
          }
          if (r.status === RequestStatus.REJECTED) counts[r.productCode].rejected += r.quantity;
      });
      return Object.values(counts).sort((a,b) => b.requested - a.requested);
  }, [validRequests, products, reportDateFrom, reportDateTo]);

  // ... (rest of stats calculations)
  const driverStats = useMemo(() => {
      const drivers = users.filter(u => u.role === UserRole.DELIVERY);
      const filteredReqs = validRequests.filter(filterByDate);
      
      return drivers.map(driver => {
          const driverTasks = filteredReqs.filter(r => r.driverId === driver.id);
          const completed = driverTasks.filter(r => r.status === RequestStatus.COMPLETED || r.status === RequestStatus.DELIVERED).length;
          const pending = driverTasks.length - completed;
          
          return {
              name: driver.name,
              total: driverTasks.length,
              completed,
              pending
          };
      }).sort((a, b) => b.total - a.total);
  }, [users, validRequests, reportDateFrom, reportDateTo]);

  const operationsReportData = useMemo(() => {
      const parseReportDate = (value: any): Date | null => {
          if (!value) return null;
          if (value instanceof Date) return value;
          if (typeof value === 'number') return new Date(value);
          if (typeof value === 'string') {
              const d = new Date(value);
              return isNaN(d.getTime()) ? null : d;
          }
          if (typeof value === 'object' && typeof value.toDate === 'function') {
              return value.toDate();
          }
          if (typeof value === 'object' && 'seconds' in value) {
              return new Date(value.seconds * 1000);
          }
          return null;
      };

      const filtered = validRequests
          .filter(filterByDate)
          .sort((a,b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      
      const formatTime = (ts: any) => {
          const d = parseReportDate(ts);
          if (!d) return '-';
          try {
              return d.toLocaleTimeString('en-GB', {year: 'numeric', month: '2-digit',day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true });
          } catch (e) { return '-'; }
      };

      const formatDate = (ts: any) => {
          const d = parseReportDate(ts);
          if (!d) return '-';
          try {
              return d.toLocaleDateString('en-GB');
          } catch (e) { return '-'; }
      };

      return filtered.map(req => {
          const product = products.find(p => p.code === req.productCode);
          const source = branches.find(b => b.id === req.targetBranchId);
          const target = branches.find(b => b.id === req.requesterBranchId);
          const driver = users.find(u => u.id === req.driverId);

          return {
              id: req.id,
              date: formatDate(req.createdAt),
              reqTime: formatTime(req.createdAt),
              acceptTime: formatTime(req.respondedAt),
              expiresTime:formatTime(req.expiresAt),
              pickupTime: formatTime(req.pickedUpAt),
              deliveryTime: formatTime(req.deliveredAt),
              confirmTime: req.status === RequestStatus.COMPLETED ? formatTime(req.completedAt || req.updatedAt) : '-', 
              expireTime: req.expiresAt ? formatTime(req.expiresAt) : '-', 
              sourceName: source?.name || req.targetBranchId,
              targetName: target?.name || req.requesterBranchId,
              productName: product?.name || req.productCode,
              productCode: req.productCode,
              qty: req.quantity,
              issuedQty: req.issuedQuantity !== undefined ? req.issuedQuantity : '-',
              status: req.status,
              rejectionReason: req.rejectionReason || '-',
              driverName: driver?.name || (req.driverId ? 'مستخدم محذوف' : '-'),
              issueNumber: req.issueNumber || '-',
              receiptNumber: req.receiptNumber || '-',
              _rawCreatedAt: parseReportDate(req.createdAt)?.getTime() || null,
              _rawRespondedAt: parseReportDate(req.respondedAt)?.getTime() || null,
              _rawCompletedAt: parseReportDate(req.completedAt || req.updatedAt)?.getTime() || null,
              _rawExpiresAt: parseReportDate(req.expiresAt)?.getTime() || null,
          };
      });
  }, [validRequests, reportDateFrom, reportDateTo, branches, products, users]);

  const requestStatusStats = useMemo(() => {
      const filtered = validRequests.filter(filterByDate);
      const statusCounts: Record<string, number> = { [RequestStatus.COMPLETED]: 0, [RequestStatus.REJECTED]: 0, [RequestStatus.EXPIRED]: 0, [RequestStatus.CANCELLED]: 0, [RequestStatus.PENDING]: 0 };
      filtered.forEach(r => {
          if (statusCounts[r.status] !== undefined) statusCounts[r.status]++;
          else statusCounts[RequestStatus.PENDING]++;
      });
      const data = [
          { name: 'مكتملة', value: statusCounts[RequestStatus.COMPLETED], color: '#10b981' },
          { name: 'مرفوضة', value: statusCounts[RequestStatus.REJECTED], color: '#ef4444' },
          { name: 'منتهية (وقت)', value: statusCounts[RequestStatus.EXPIRED], color: '#f59e0b' },
          { name: 'ملغاة', value: statusCounts[RequestStatus.CANCELLED], color: '#94a3b8' },
          { name: 'جارية', value: (filtered.length - (statusCounts[RequestStatus.COMPLETED] + statusCounts[RequestStatus.REJECTED] + statusCounts[RequestStatus.EXPIRED] + statusCounts[RequestStatus.CANCELLED])), color: '#3b82f6' }
      ];
      return data.filter(d => d.value > 0);
  }, [validRequests, reportDateFrom, reportDateTo]);

  // ... (rest of methods like imports, exports, saves)
  // Re-pasting handleImport etc.. (assumed same as previous unless changed)
  
  const matchesWildcard = (text: string, pattern: string) => {
    if (!pattern) return true;
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped.replace(/\\\*/g, '.*'), 'i');
    return regex.test(text);
  };

  const filteredProductsList = useMemo(() => {
    if (!productSearchTerm) return products;
    return products.filter(p => matchesWildcard(p.name, productSearchTerm) || matchesWildcard(p.code, productSearchTerm) || matchesWildcard(p.barcode, productSearchTerm));
  }, [products, productSearchTerm]);

  const filteredStocksList = useMemo(() => {
      if (stocks.length === 0) return [];
      return stocks.filter(s => {
          if (!stockSearchTerm) return true;
          const branchName = branches.find(b => b.id === s.branchId)?.name || '';
          const prodName = products.find(p => p.code === s.productCode)?.name || '';
          const prodCode = s.productCode || '';
          return matchesWildcard(branchName, stockSearchTerm) || matchesWildcard(prodName, stockSearchTerm) || matchesWildcard(prodCode, stockSearchTerm);
      });
  }, [stocks, branches, products, stockSearchTerm]);

  const paginatedStocks = useMemo(() => {
      const start = (stockPage - 1) * STOCK_ITEMS_PER_PAGE;
      return filteredStocksList.slice(start, start + STOCK_ITEMS_PER_PAGE);
  }, [filteredStocksList, stockPage]);

  const totalStockPages = Math.ceil(filteredStocksList.length / STOCK_ITEMS_PER_PAGE);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>, importer: (data: any[]) => Promise<any>, transform: (row: any) => any, name: string) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
          try {
              setIsSyncing(true);
              const bstr = evt.target?.result;
              const wb = XLSX.read(bstr, { type: 'binary' });
              const ws = wb.Sheets[wb.SheetNames[0]];
              const data = XLSX.utils.sheet_to_json(ws);
              const parsed = data.map(transform).filter(Boolean);
              if (parsed.length > 0) {
                  await importer(parsed);
                  addNotification(`تم استيراد ${parsed.length} ${name} بنجاح`, "success");
              } else {
                  addNotification("لم يتم العثور على بيانات صالحة للاستيراد", "warning");
              }
          } catch(err) {
              addNotification(`فشل استيراد ${name}`, "error");
          } finally {
              setIsSyncing(false);
          }
      };
      reader.readAsBinaryString(file);
      e.target.value = '';
  };

  const handleProductImport = (e: React.ChangeEvent<HTMLInputElement>) => handleImport(e, bulkImportProducts, (row) => ({
      name: row['Name'] || row['name'] || row['اسم الصنف'] || 'Unknown', 
      code: String(row['Code'] || row['code'] || row['كود'] || Math.random().toString(36).substr(2, 5)), 
      barcode: String(row['Barcode'] || row['barcode'] || row['باركود'] || ''), 
      isFridge: !!(row['Fridge'] || row['isFridge'] || row['ثلاجة']), 
      isControlled: !!(row['Controlled'] || row['isControlled'] || row['خاضع للإشراف']) 
  }), 'صنف');

  const handleBranchImport = (e: React.ChangeEvent<HTMLInputElement>) => handleImport(e, bulkImportBranches, (row) => ({
      id: row['ID'] || `b-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: row['Name'] || row['name'] || row['الفرع'] || 'Unknown',
      address: row['Address'] || row['address'] || row['العنوان'] || '',
      region: row['Region'] || row['region'] || row['المنطقة'] || '',
      location: { lat: parseFloat(row['Lat'] || '31.235'), lng: parseFloat(row['Lng'] || '29.95') }
  }), 'فرع');

  const handleStockImport = (e: React.ChangeEvent<HTMLInputElement>) => handleImport(e, bulkImportStock, (row) => {
      const branchNameOrId = row['Branch'] || row['branch'] || row['الفرع'] || '';
      const branch = branches.find(b => b.name === branchNameOrId || b.id === branchNameOrId);
      const productNameOrCode = row['Product'] || row['product'] || row['Code'] || row['code'] || row['الصنف'] || '';
      const product = products.find(p => p.name === productNameOrCode || p.code === String(productNameOrCode));
      const quantity = parseInt(row['Quantity'] || row['qty'] || row['quantity'] || row['الكمية'] || '0');
      if (branch && product) return { branchId: branch.id, productCode: product.code, quantity, id: `${branch.id}_${product.code}` };
      return null;
  }, 'سجل مخزون');

  const handleFaviconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      // Limit size to 100KB to avoid Firestore issues (increased slightly for better quality)
      if (file.size > 100 * 1024) {
          addNotification("حجم الصورة كبير جداً. يجب أن يكون أقل من 100KB", "error");
          return;
      }

      const reader = new FileReader();
      reader.onload = (evt) => {
          const result = evt.target?.result as string;
          if (result) {
              updateSystemConfig({ faviconUrl: result });
              addNotification("تم تحديث أيقونة الموقع بنجاح", "success");
          }
      };
      reader.readAsDataURL(file);
      e.target.value = '';
  };

  const handleProductExport = () => { const data = products.map(p => ({ 'كود': p.code, 'اسم الصنف': p.name, 'باركود': p.barcode, 'ثلاجة': p.isFridge ? 'نعم' : 'لا', 'خاضع للإشراف': p.isControlled ? 'نعم' : 'لا' })); const ws = XLSX.utils.json_to_sheet(data); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Products"); XLSX.writeFile(wb, "Products_List.xlsx"); };
  const handleStockExport = () => { const data = stocks.map(s => { const b = branches.find(br => br.id === s.branchId); const p = products.find(pr => pr.code === s.productCode); return { 'الفرع': b?.name || s.branchId, 'كود الصنف': s.productCode, 'اسم الصنف': p?.name || 'Unknown', 'الكمية': s.quantity }; }); const ws = XLSX.utils.json_to_sheet(data); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Stocks"); XLSX.writeFile(wb, "Stock_Inventory.xlsx"); };
  
  const handleOperationsExport = () => {
      const data = operationsReportData.map(r => ({
          'التاريخ': r.date,
          'رقم الطلب': r.id.slice(-6),
          'الصنف': r.productName,
          'كود الصنف': r.productCode,
          'من (المورد)': r.sourceName,
          'إلى (الطالب)': r.targetName,
          'وقت الطلب': r.reqTime,
          'وقت رد المورد': r.acceptTime,
          'وقت انتهاء الطلب': r.expireTime,
          'وقت تأكيد الفرع الطالب': r.confirmTime,
          'الكمية': r.qty,
          'المصروف': r.issuedQty,
          'الحالة': r.status,
          'رقم الإذن': r.issueNumber,
          'رقم الاستلام (الايصال)': r.receiptNumber,
          'سبب الرفض': r.rejectionReason,
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Operations_Log");
      XLSX.writeFile(wb, `Operations_Report_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleSaveStock = async (e: React.FormEvent) => { e.preventDefault(); if (!stockForm.branchId || !stockForm.productCode) { addNotification("يرجى اختيار الفرع والصنف", "error"); return; } try { await updateStock(stockForm.branchId, stockForm.productCode, stockForm.quantity); addNotification("تم تحديث رصيد المخزون بنجاح", "success"); setStockForm({ branchId: '', productCode: '', quantity: 0 }); } catch (error) { console.error("Save stock error", error); } };
  const handleFetchInsights = async () => { if (!process.env.API_KEY) { addNotification("مفتاح API غير متوفر", "error"); return; } setIsLoadingInsights(true); try { const analysisRequests = validRequests.sort((a, b) => b.createdAt - a.createdAt).slice(0, 100); const analysis = await getAdminInsights(analysisRequests, products, branches); setInsights(analysis); addNotification("تم تحديث التحليل الذكي", "success"); } catch (error) { console.error("AI Analysis Failed:", error); addNotification("تعذر إجراء التحليل", "error"); } finally { setIsLoadingInsights(false); } };
  
  const handleAddBranch = async (e: React.FormEvent) => { e.preventDefault(); if (!newBranch.name) { addNotification("يرجى إدخال اسم الفرع", "error"); return; } const branchPayload: Branch = { id: editingBranchId || `b-${Date.now()}`, name: newBranch.name || '', address: newBranch.address || '', region: newBranch.region || '', location: newBranch.location || { lat: 31.235, lng: 29.95 } }; try { if (editingBranchId) { await editBranch(branchPayload); setEditingBranchId(null); addNotification("تم تحديث بيانات الفرع", "success"); } else { await addBranch(branchPayload); addNotification("تم إضافة الفرع الجديد", "success"); } setNewBranch({ name: '', address: '', region: '', location: { lat: 31.235, lng: 29.95 } }); } catch (error) { console.error("Error saving branch:", error); } };
  const handleSaveUser = async (e: React.FormEvent) => { e.preventDefault(); if (!newUser.username || !newUser.name) { addNotification("يرجى إدخال الاسم واسم المستخدم", "error"); return; } try { const userData: any = { ...newUser }; if (editingUserId && !userData.password) delete userData.password; if (editingUserId) { await updateUser(editingUserId, userData); setEditingUserId(null); addNotification("تم تحديث بيانات المستخدم", "success"); } else { await addUser({ ...userData, id: `u-${Date.now()}` } as User); addNotification("تم إضافة المستخدم", "success"); } setNewUser({ role: UserRole.BRANCH_MANAGER, username: '', password: '', name: '', branchId: '', managedBranchIds: [], managedRegions: [], startLocation: { name: 'المخزن الرئيسي', lat: 31.235, lng: 29.95 } }); } catch (error) { console.error("User Save Error", error); } };
  const handleSaveProduct = async (e: React.FormEvent) => { e.preventDefault(); if (!newProduct.name || !newProduct.code) { addNotification("الاسم والكود حقول إلزامية", "error"); return; } try { if (editingProductCode) { await editProduct({ ...newProduct, code: editingProductCode } as Product); setEditingProductCode(null); addNotification("تم تحديث الصنف", "success"); } else { if (products.some(p => p.code === newProduct.code)) { addNotification("كود الصنف موجود بالفعل", "error"); return; } await addProduct(newProduct as Product); addNotification("تم إضافة الصنف", "success"); } setNewProduct({ name: '', code: '', barcode: '', isFridge: false, isControlled: false }); } catch (error) { console.error("Save product error", error); } };
  const startEditUser = (user: User) => { setEditingUserId(user.id); setNewUser({ ...user, password: '', managedRegions: user.managedRegions || [] }); };

  useEffect(() => {
    if (activeTab === 'overview' && requests.length > 0 && !insights) handleFetchInsights();
  }, [activeTab]);

  return (
    <div className="space-y-8 pb-10">
      <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx, .xls, .csv" onChange={handleBranchImport} />
      <input type="file" ref={productFileInputRef} className="hidden" accept=".xlsx, .xls, .csv" onChange={handleProductImport} />
      <input type="file" ref={stockFileInputRef} className="hidden" accept=".xlsx, .xls, .csv" onChange={handleStockImport} />
      <input type="file" ref={faviconInputRef} className="hidden" accept="image/png, image/jpeg, image/x-icon, image/svg+xml" onChange={handleFaviconUpload} />

      {isSyncing && (
          <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center backdrop-blur-sm animate-fade-in">
              <div className="bg-white p-8 rounded-2xl shadow-2xl flex flex-col items-center gap-4">
                  <RefreshCw size={48} className="text-orange-500 animate-spin" />
                  <h3 className="text-xl font-black text-slate-900">جاري معالجة البيانات...</h3>
              </div>
          </div>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-2 flex flex-wrap gap-2">
        <TabButton id="overview" label="نظرة عامة" icon={<LayoutDashboard size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="reports" label="مركز التقارير" icon={<FileText size={18} />} active={activeTab} set={setActiveTab} />
        {/* ... other buttons ... */}
        <TabButton id="area" label="إدارة المنطقة" icon={<ShieldCheck size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="inventory" label="مشاكل الجرد" icon={<ClipboardList size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="shortages" label="النواقص" icon={<AlertTriangle size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="branches" label="الفروع" icon={<Building size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="users" label="المستخدمين" icon={<Users size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="roles" label="الصلاحيات" icon={<Shield size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="products" label="الأصناف" icon={<PackagePlus size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="stock" label="المخزون" icon={<Database size={18} />} active={activeTab} set={setActiveTab} />
        <TabButton id="settings" label="الإعدادات" icon={<Server size={18} />} active={activeTab} set={setActiveTab} />
      </div>

      {activeTab === 'overview' && (
          <div className="space-y-6 animate-fade-in">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard title="إجمالي الطلبات" value={requests.length} icon={<Package size={20}/>} color="blue" />
                  <StatCard title="مكتملة" value={requestStatusStats.find(s => s.name === 'مكتملة')?.value || 0} icon={<CheckCircle size={20}/>} color="green" />
                  <StatCard title="مشاكل" value={(requestStatusStats.find(s => s.name === 'مرفوضة')?.value || 0) + (requestStatusStats.find(s => s.name === 'منتهية (وقت)')?.value || 0)} icon={<AlertCircle size={20}/>} color="red" />
                  <StatCard title="نشطة حالياً" value={requestStatusStats.find(s => s.name === 'جارية')?.value || 0} icon={<Activity size={20}/>} color="orange" />
              </div>
              <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
                  <div className="relative z-10">
                      <h3 className="text-xl font-black mb-4 flex items-center gap-2"><Sparkles className="text-yellow-400"/> تحليل الذكاء الاصطناعي (Gemini AI)</h3>
                      {isLoadingInsights ? (
                          <div className="flex items-center gap-2 text-slate-300 font-bold"><Loader2 className="animate-spin"/> جاري تحليل البيانات...</div>
                      ) : (
                          <div className="prose prose-invert max-w-none text-sm font-medium leading-relaxed" dangerouslySetInnerHTML={{ __html: insights || "لا توجد تحليلات متاحة حالياً. اضغط تحديث لجلب بيانات جديدة." }}></div>
                      )}
                      <button onClick={handleFetchInsights} className="mt-4 bg-white text-slate-900 px-4 py-2 rounded-xl font-black text-xs hover:bg-slate-200 transition shadow-lg flex items-center gap-2">
                          <RefreshCw size={14} className={isLoadingInsights ? "animate-spin" : ""}/> تحديث التحليل
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Reports Section with Archive Loader */}
      {activeTab === 'reports' && (
          <div className="space-y-6 animate-fade-in">
             <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-4 rounded-xl shadow-sm border border-slate-200">
                 <div className="flex gap-2 bg-slate-100 p-1 rounded-xl flex-wrap">
                     {/* Sub-tab buttons */}
                     <button onClick={() => setReportSubView('PRODUCTS')} className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${reportSubView === 'PRODUCTS' ? 'bg-white shadow-md text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}>تقرير الأصناف</button>
                     <button onClick={() => setReportSubView('OPERATIONS')} className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${reportSubView === 'OPERATIONS' ? 'bg-white shadow-md text-blue-700' : 'text-slate-500 hover:text-blue-600'}`}>سجل العمليات</button>
                     <button onClick={() => setReportSubView('ANALYSIS')} className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${reportSubView === 'ANALYSIS' ? 'bg-white shadow-md text-purple-700' : 'text-slate-500 hover:text-purple-600'}`}>تحليل العمليات</button>
                 </div>
                 <div className="flex items-center gap-2 text-slate-700">
                     <span className="text-[10px] font-black uppercase text-slate-400">تصفية التاريخ:</span>
                     <input type="date" className="p-2 border rounded-lg text-xs font-bold outline-none bg-white text-black" value={reportDateFrom} onChange={(e) => setReportDateFrom(e.target.value)} />
                     <span className="text-slate-400">-</span>
                     <input type="date" className="p-2 border rounded-lg text-xs font-bold outline-none bg-white text-black" value={reportDateTo} onChange={(e) => setReportDateTo(e.target.value)} />
                     
                     <button 
                        onClick={handleLoadArchive}
                        disabled={isLoadingArchive || !reportDateFrom}
                        className={`flex items-center gap-1 bg-slate-800 text-white px-3 py-2 rounded-lg text-xs font-bold hover:bg-black transition shadow-md disabled:opacity-50 disabled:cursor-not-allowed`}
                        title="جلب بيانات قديمة من قاعدة البيانات (أقدم من 7 أيام)"
                     >
                        {isLoadingArchive ? <Loader2 size={12} className="animate-spin"/> : <CloudDownload size={14}/>}
                        <span className="hidden sm:inline">تحميل من الأرشيف</span>
                     </button>
                 </div>
             </div>

             {reportSubView === 'PRODUCTS' && (
                 <div className="grid lg:grid-cols-3 gap-6">
                     <div className="lg:col-span-3 bg-white p-6 rounded-2xl shadow-sm border border-slate-200 h-96">
                         <h3 className="text-lg font-black text-slate-800 mb-6 flex items-center gap-2"><PackageSearch size={20} className="text-purple-600"/> الأصناف الأكثر تداولاً (Top 10)</h3>
                         <ResponsiveContainer width="100%" height="100%">
                             <BarChart data={productStats.slice(0, 10)} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                                 <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                 <XAxis dataKey="name" tick={{fontSize: 10, fontWeight: 'bold'}} interval={0} angle={-15} textAnchor="end" height={60}/>
                                 <YAxis tick={{fontSize: 10}}/>
                                 <Tooltip cursor={{fill: '#f8fafc'}} contentStyle={{borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'}}/>
                                 <Legend wrapperStyle={{paddingTop: '20px'}}/>
                                 <Bar name="إجمالي المطلوب" dataKey="requested" fill="#8b5cf6" radius={[4, 4, 0, 0]} barSize={30} />
                                 <Bar name="تم الصرف" dataKey="approved" fill="#10b981" radius={[4, 4, 0, 0]} barSize={30} />
                             </BarChart>
                         </ResponsiveContainer>
                     </div>
                     <div className="lg:col-span-3 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                         <div className="p-4 border-b bg-slate-50"><h3 className="font-black text-slate-800">تفاصيل حركة الأصناف (أعلى 50)</h3></div>
                         <div className="overflow-x-auto max-h-[500px] custom-scrollbar">
                             <table className="w-full text-right text-sm">
                                 <thead className="bg-slate-100 text-slate-600 font-bold border-b sticky top-0"><tr><th className="p-4">الصنف</th><th className="p-4">إجمالي الطلب</th><th className="p-4">تم الصرف</th><th className="p-4">مرفوض</th><th className="p-4">نسبة التوفر</th></tr></thead>
                                 <tbody className="divide-y divide-slate-100">
                                     {productStats.slice(0, 50).map((p, idx) => (
                                         <tr key={idx} className="hover:bg-slate-50 text-black">
                                             <td className="p-4 font-bold">{p.name}</td>
                                             <td className="p-4">{p.requested}</td>
                                             <td className="p-4 text-green-600 font-bold">{p.approved}</td>
                                             <td className="p-4 text-red-500">{p.rejected}</td>
                                             <td className="p-4"><div className="w-24 bg-slate-200 rounded-full h-1.5"><div className={`h-1.5 rounded-full ${p.approved/p.requested > 0.8 ? 'bg-green-500' : (p.approved/p.requested > 0.5 ? 'bg-yellow-500' : 'bg-red-500')}`} style={{width: `${(p.approved/p.requested)*100}%`}}></div></div></td>
                                         </tr>
                                     ))}
                                 </tbody>
                             </table>
                         </div>
                     </div>
                 </div>
             )}

             {/* ... Other report views remain same ... */}

             {reportSubView === 'OPERATIONS' && (
                 <div className="space-y-4 animate-fade-in">
                     <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex justify-between items-center">
                         <div>
                             <h3 className="text-lg font-black text-slate-900 flex items-center gap-2"><FileClock size={20} className="text-blue-600"/> سجل العمليات التفصيلي</h3>
                             <p className="text-slate-500 text-xs font-bold mt-1">تقرير شامل بجميع التبادلات، التوقيتات، وحالات الرفض.</p>
                         </div>
                         <button onClick={handleOperationsExport} className="bg-blue-600 text-white px-6 py-3 rounded-xl font-black text-xs flex items-center gap-2 hover:bg-blue-700 transition shadow-lg">
                             <Download size={16}/> تصدير السجل (Excel)
                         </button>
                     </div>
                     <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                         <div className="overflow-x-auto max-h-[600px] custom-scrollbar">
                             <table className="w-full text-right text-sm min-w-[1500px]">
                                 <thead className="bg-slate-100 text-slate-600 font-bold border-b sticky top-0 z-10">
                                     <tr>
                                         <th className="p-4">تاريخ الطلب</th>
                                         <th className="p-4">وقت الطلب</th>
                                         <th className="p-4">وقت اانتهاء لطلب</th>
                                         <th className="p-4">وقت رد المورد</th>
                                         <th className="p-4">وقت تأكيد الطالب</th>
                                         <th className="p-4">رقم الإذن</th>
                                         <th className="p-4">إيصال الاستلام</th>
                                         <th className="p-4">الصنف</th>
                                         <th className="p-4">كود الصنف</th>
                                         <th className="p-4">الكمية</th>
                                         <th className="p-4">الحالة</th>
                                     </tr>
                                 </thead>
                                 <tbody className="divide-y divide-slate-100">
                                     {operationsReportData.length === 0 ? (
                                         <tr><td colSpan={11} className="p-8 text-center text-slate-400 font-bold">لا توجد عمليات مسجلة في هذا النطاق الزمني</td></tr>
                                     ) : operationsReportData.map((op, idx) => (
                                         <tr key={op.id} className="hover:bg-slate-50 text-black">
                                             <td className="p-4 font-mono text-xs text-slate-900 font-bold">{op.date}</td>
                                             <td className="p-4 text-xs font-mono">{op.reqTime}</td>
                                             <td className="p-4 text-xs font-mono">{op.expiresTime}</td>
                                             <td className="p-4 text-xs font-mono">{op.acceptTime}</td>
                                             <td className="p-4 text-xs font-mono font-bold text-green-600">{op.confirmTime}</td>
                                             <td className="p-4 text-xs font-mono">{op.issueNumber}</td>
                                             <td className="p-4 text-xs font-bold text-slate-800">{op.receiptNumber}</td>
                                             <td className="p-4 font-bold text-slate-900">{op.productName}</td>
                                             <td className="p-4 font-bold text-slate-900">{op.productCode}</td>
                                             <td className="p-4 font-bold">{op.issuedQty}</td>
                                             <td className="p-4"><span className={`px-2 py-1 rounded text-[10px] font-black ${op.status === RequestStatus.COMPLETED ? 'bg-green-100 text-green-700' : (op.status === RequestStatus.REJECTED ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700')}`}>{op.status}</span></td>
                                         </tr>
                                     ))}
                                 </tbody>
                             </table>
                         </div>
                     </div>
                 </div>
             )}

             {reportSubView === 'ANALYSIS' && (
                 <OperationsAnalysis data={operationsReportData} />
             )}
          </div>
      )}
      
      {activeTab === 'delivery_monitor' && <DistributionView />} 
      
      {/* ... rest of tabs ... */}
      {activeTab === 'settings' && (
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 animate-fade-in">
              <h3 className="text-lg font-black text-slate-900 mb-4 flex items-center gap-2"><Settings size={20}/> إعدادات النظام</h3>
              <div className="space-y-4 max-w-xl">
                  {/* ... settings content ... */}
                  <div>
                      <label className="text-xs font-bold text-slate-500 block mb-1">رابط Google Sheets (CSV)</label>
                      <div className="flex gap-2">
                          <input type="text" className="flex-1 p-3 border rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500 text-black" value={gsUrl} onChange={e => setGsUrl(e.target.value)} />
                          <button onClick={() => { updateSystemConfig({ googleSheetsUrl: gsUrl }); addNotification("تم حفظ الرابط", "success"); }} className="bg-blue-600 text-white px-4 rounded-xl font-black text-xs">حفظ</button>
                      </div>
                  </div>

                  <div>
                      <label className="text-xs font-bold text-slate-500 block mb-1">أيقونة الموقع (Favicon)</label>
                      <div className="flex items-center gap-4 p-3 border rounded-xl bg-slate-50">
                          {systemConfig.faviconUrl ? (
                              <img src={systemConfig.faviconUrl} alt="Favicon" className="w-10 h-10 rounded-lg border bg-white object-contain" />
                          ) : (
                              <div className="w-10 h-10 rounded-lg border bg-white flex items-center justify-center text-slate-300"><Sparkles size={16}/></div>
                          )}
                          <div className="flex flex-col gap-1">
                              <button onClick={() => faviconInputRef.current?.click()} className="bg-slate-800 text-white px-4 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-black transition shadow-sm">
                                  <Upload size={14}/> رفع صورة (Max 100KB)
                              </button>
                              <p className="text-[10px] text-slate-400 font-bold">يدعم PNG, JPG, ICO, SVG</p>
                          </div>
                          {systemConfig.faviconUrl && (
                              <button onClick={() => { updateSystemConfig({ faviconUrl: '' }); addNotification("تم حذف الأيقونة", "info"); }} className="mr-auto text-red-500 text-xs font-bold hover:bg-red-50 px-3 py-1 rounded transition">حذف</button>
                          )}
                      </div>
                  </div>
                  <div className="pt-4 border-t border-slate-100">
                      <button onClick={syncStockFromSheets} className="w-full bg-green-600 text-white py-3 rounded-xl font-black flex items-center justify-center gap-2 hover:bg-green-700 transition shadow-lg">
                          <FileSpreadsheet size={18}/> مزامنة المخزون من Google Sheets
                      </button>
                  </div>
                   <div className="pt-4 border-t border-slate-100">
                       <h4 className="font-bold text-red-600 mb-2 flex items-center gap-2"><AlertTriangle size={16}/> منطقة الخطر</h4>
                       <button onClick={cancelAllActiveRequests} className="w-full bg-red-50 text-red-600 border border-red-200 py-3 rounded-xl font-black flex items-center justify-center gap-2 hover:bg-red-100 transition">
                           <Ban size={18}/> إلغاء جميع الطلبات النشطة
                       </button>
                   </div>
              </div>
          </div>
      )}
      
      {/* ... sub-system views (stock, branches, users, etc.) ... */}
      {/* For brevity, assuming other tabs are rendered as they were */}
      {activeTab === 'stock' && (
        <div className="grid lg:grid-cols-3 gap-8 animate-fade-in text-black">
            <div className="bg-white rounded-2xl shadow-lg border-t-4 border-orange-500 h-fit overflow-hidden">
                <div className="p-6 border-b bg-slate-50 flex justify-between items-center"><h3 className="font-black text-xl text-slate-900 flex items-center gap-2"><Database size={24} className="text-orange-600"/> إدارة المخزون</h3></div>
                <form onSubmit={handleSaveStock} className="p-6 space-y-4">
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">الفرع</label><select className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-bold text-sm" value={stockForm.branchId} onChange={e => setStockForm({...stockForm, branchId: e.target.value})}><option value="">-- اختر الفرع --</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">الصنف</label><input list="products-list" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-bold text-sm" placeholder="ابحث عن الصنف بالاسم أو الكود..." value={stockForm.productCode} onChange={e => setStockForm({...stockForm, productCode: e.target.value})} /><datalist id="products-list">{products.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</datalist></div>
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">الكمية</label><input type="number" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-mono text-lg font-bold" value={stockForm.quantity} onChange={e => setStockForm({...stockForm, quantity: parseInt(e.target.value) || 0})} /></div>
                    <button type="submit" className="w-full bg-orange-600 text-white py-4 rounded-xl font-black shadow-lg hover:bg-orange-700 transition flex items-center justify-center gap-2"><Save size={18}/> حفظ الرصيد</button>
                </form>
            </div>
            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-black text-slate-800 flex items-center gap-2"><ListChecks size={20}/> أرصدة الفروع (بحث)</h3>
                    <div className="flex gap-2 w-full sm:w-auto">
                        <div className="relative flex-1 sm:flex-none"><Search className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} /><input type="text" placeholder="بحث..." className="w-full sm:w-48 pr-9 pl-3 py-2 border rounded-lg text-xs font-bold focus:ring-2 focus:ring-orange-500 outline-none" value={stockSearchTerm} onChange={(e) => { setStockSearchTerm(e.target.value); setStockPage(1); }} /></div>
                        <button onClick={() => fetchStocks(100)} className="bg-blue-600 text-white px-3 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-blue-700 transition shadow-sm"><RefreshCw size={14}/> تحميل عينة</button>
                        <button onClick={() => stockFileInputRef.current?.click()} className="bg-slate-800 text-white px-3 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-black transition shadow-sm" disabled={isSyncing}><Upload size={14}/> {isSyncing ? 'جاري...' : 'استيراد'}</button>
                        <button onClick={handleStockExport} className="bg-green-600 text-white px-3 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-green-700 transition shadow-sm"><Download size={14}/> تصدير</button>
                    </div>
                </div>
                <div className="overflow-x-auto min-h-[400px]">
                    <table className="w-full text-right text-black text-sm">
                        <thead className="bg-slate-100 border-b font-black text-slate-600 uppercase text-xs"><tr><th className="p-4">الفرع</th><th className="p-4">اسم الصنف</th><th className="p-4">الكود</th><th className="p-4">الكمية</th><th className="p-4 text-center">إجراءات</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {paginatedStocks.length === 0 ? (<tr><td colSpan={5} className="p-8 text-center text-slate-400 font-bold">يرجى استخدام البحث أو زر "تحميل عينة" لعرض البيانات</td></tr>) : paginatedStocks.map(s => { const b = branches.find(br => br.id === s.branchId); const p = products.find(pr => pr.code === s.productCode); return (<tr key={`${s.branchId}_${s.productCode}`} className="hover:bg-slate-50 transition"><td className="p-4 font-bold text-slate-700">{b?.name || s.branchId}</td><td className="p-4 font-black text-slate-900">{p?.name || 'Unknown'}</td><td className="p-4 font-mono text-slate-500 text-xs">{s.productCode}</td><td className={`p-4 font-mono font-bold ${s.quantity <= 5 ? 'text-red-600' : 'text-green-600'}`}>{s.quantity}</td><td className="p-4 text-center flex justify-center gap-2"><button onClick={() => setStockForm({ branchId: s.branchId, productCode: s.productCode, quantity: s.quantity })} className="p-1.5 bg-blue-50 text-blue-600 rounded hover:bg-blue-100"><Edit2 size={14}/></button><button onClick={() => deleteStock(s.branchId, s.productCode)} className="p-1.5 bg-red-50 text-red-600 rounded hover:bg-red-100"><Trash2 size={14}/></button></td></tr>); })}
                        </tbody>
                    </table>
                </div>
                {totalStockPages > 1 && (<div className="p-3 border-t border-slate-200 bg-slate-50 flex justify-between items-center"><button onClick={() => setStockPage(Math.max(1, stockPage - 1))} disabled={stockPage === 1} className="px-3 py-1.5 rounded-lg bg-white border hover:bg-slate-100 disabled:opacity-50 text-xs font-bold flex items-center gap-1"><ChevronRight size={14}/> السابق</button><span className="text-xs font-black text-slate-600">صفحة {stockPage} من {totalStockPages}</span><button onClick={() => setStockPage(Math.min(totalStockPages, stockPage + 1))} disabled={stockPage === totalStockPages} className="px-3 py-1.5 rounded-lg bg-white border hover:bg-slate-100 disabled:opacity-50 text-xs font-bold flex items-center gap-1">التالي <ChevronLeft size={14}/></button></div>)}
            </div>
        </div>
      )}

      {/* ... (Rest of products/branches/users tabs logic same as before, simplified for brevity as no changes requested there) */}
      {/* Ensure Products, Branches, Users tabs are rendered similarly to before */}
      {activeTab === 'products' && (
        <div className="grid lg:grid-cols-3 gap-8 animate-fade-in text-black">
            {/* ... Products Content ... */}
            <div className="bg-white rounded-2xl shadow-lg border-t-4 border-orange-500 h-fit overflow-hidden">
                <div className="p-6 border-b bg-slate-50 flex justify-between items-center"><h3 className="font-black text-xl text-slate-900 flex items-center gap-2">{editingProductCode ? <Edit2 size={24} className="text-blue-600"/> : <PackagePlus size={24} className="text-orange-600"/>}{editingProductCode ? 'تعديل صنف' : 'إضافة صنف جديد'}</h3>{editingProductCode && <button onClick={() => {setEditingProductCode(null); setNewProduct({ name: '', code: '', barcode: '', isFridge: false, isControlled: false });}} className="text-xs text-red-500 font-bold bg-red-50 px-2 py-1 rounded hover:bg-red-100">إلغاء</button>}</div>
                <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">اسم الصنف</label><input type="text" required className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black transition-colors font-bold" value={newProduct.name} onChange={e => setNewProduct({...newProduct, name: e.target.value})} placeholder="مثال: Panadol Extra" /></div>
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">كود الصنف</label><input type="text" required disabled={!!editingProductCode} className={`w-full p-3 border rounded-xl outline-none text-black font-mono font-bold ${editingProductCode ? 'bg-gray-100 text-gray-500' : 'bg-gray-50 focus:bg-white focus:ring-2 focus:ring-orange-500'}`} value={newProduct.code} onChange={e => setNewProduct({...newProduct, code: e.target.value})} placeholder="مثال: 102030" /></div>
                    <div><label className="text-xs font-bold text-slate-400 block mb-1 flex items-center gap-2"><ScanBarcode size={14}/> الباركود الدولي</label><input type="text" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-mono" value={newProduct.barcode} onChange={e => setNewProduct({...newProduct, barcode: e.target.value})} placeholder="Scan..." /></div>
                    <div className="flex gap-4 pt-2"><label className="flex items-center gap-2 cursor-pointer bg-slate-50 p-2 rounded-lg border border-slate-200 flex-1 hover:bg-slate-100 transition"><input type="checkbox" className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500" checked={newProduct.isFridge || false} onChange={e => setNewProduct({...newProduct, isFridge: e.target.checked})} /><span className="text-xs font-bold text-slate-700 flex items-center gap-1"><Snowflake size={14} className="text-blue-500"/> ثلاجة</span></label><label className="flex items-center gap-2 cursor-pointer bg-slate-50 p-2 rounded-lg border border-slate-200 flex-1 hover:bg-slate-100 transition"><input type="checkbox" className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500" checked={newProduct.isControlled || false} onChange={e => setNewProduct({...newProduct, isControlled: e.target.checked})} /><span className="text-xs font-bold text-slate-700 flex items-center gap-1"><ShieldAlert size={14} className="text-amber-500"/> خاضع للإشراف</span></label></div>
                    <button type="submit" className={`w-full py-4 rounded-xl font-black shadow-lg transition flex items-center justify-center gap-2 text-white ${editingProductCode ? 'bg-blue-600 hover:bg-blue-700' : 'bg-orange-600 hover:bg-orange-700'}`}>{editingProductCode ? <Save size={18}/> : <PlusCircle size={18}/>} {editingProductCode ? 'حفظ التعديلات' : 'إضافة الصنف'}</button>
                </form>
            </div>
            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3"><h3 className="font-black text-slate-800 flex items-center gap-2"><Package size={20}/> قائمة الأصناف ({filteredProductsList.length})</h3><div className="flex gap-2 w-full sm:w-auto"><div className="relative flex-1 sm:flex-none"><Search className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} /><input type="text" placeholder="بحث..." className="w-full sm:w-48 pr-9 pl-3 py-2 border rounded-lg text-xs font-bold focus:ring-2 focus:ring-orange-500 outline-none" value={productSearchTerm} onChange={(e) => setProductSearchTerm(e.target.value)} /></div><button onClick={() => productFileInputRef.current?.click()} className="bg-slate-800 text-white px-3 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-black transition shadow-sm" disabled={isSyncing}><Upload size={14}/> {isSyncing ? 'جاري...' : 'استيراد'}</button><button onClick={handleProductExport} className="bg-green-600 text-white px-3 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-green-700 transition shadow-sm"><Download size={14}/> تصدير</button></div></div>
                <div className="overflow-x-auto max-h-[600px] custom-scrollbar"><table className="w-full text-right text-black text-sm"><thead className="bg-slate-100 border-b font-black sticky top-0 z-10 shadow-sm text-slate-600 uppercase text-xs"><tr><th className="p-4">الاسم</th><th className="p-4">الكود</th><th className="p-4">الباركود</th><th className="p-4">الخصائص</th><th className="p-4 text-center">إجراءات</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredProductsList.slice(0, 100).map(p => (<tr key={p.code} className="hover:bg-slate-50 transition"><td className="p-4 font-bold text-slate-900">{p.name}</td><td className="p-4 font-mono text-slate-600 text-xs">{p.code}</td><td className="p-4 font-mono text-slate-500 text-xs">{p.barcode || '-'}</td><td className="p-4 flex gap-2">{p.isFridge && <span className="bg-blue-100 text-blue-700 px-2 py-1 rounded text-[10px] font-black border border-blue-200 flex items-center gap-1"><Snowflake size={12}/> ثلاجة</span>}{p.isControlled && <span className="bg-amber-100 text-amber-700 px-2 py-1 rounded text-[10px] font-black border border-amber-200 flex items-center gap-1"><ShieldAlert size={12}/> إشراف</span>}</td><td className="p-4 text-center"><div className="flex justify-center gap-2"><button onClick={() => { setEditingProductCode(p.code); setNewProduct(p); }} className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition shadow-sm border border-blue-100"><Edit2 size={16}/></button><button onClick={() => deleteProduct(p.code)} className="p-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition shadow-sm border border-red-100"><Trash2 size={16}/></button></div></td></tr>))}</tbody></table>{filteredProductsList.length > 100 && (<div className="p-4 text-center text-xs font-bold text-slate-400 bg-slate-50 border-t">يتم عرض أول 100 نتيجة من أصل {filteredProductsList.length}. استخدم البحث للوصول لباقي النتائج.</div>)}</div>
            </div>
        </div>
      )}

      {activeTab === 'branches' && (
        <div className="grid lg:grid-cols-3 gap-8 animate-fade-in text-black">
          <div className="bg-white rounded-2xl shadow-lg border-t-4 border-orange-500 h-fit overflow-hidden">
              <div className="p-6 border-b bg-slate-50"><h3 className="font-black text-xl text-slate-900">{editingBranchId ? 'تعديل فرع' : 'إضافة فرع جديد'}</h3></div>
              <form onSubmit={handleAddBranch} className="p-6 space-y-4">
                  <div><label className="text-xs font-bold text-slate-400 block mb-1">اسم الصيدلية</label><input type="text" required className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black transition-colors" value={newBranch.name} onChange={e => setNewBranch({...newBranch, name: e.target.value})} /></div>
                  <div><label className="text-xs font-bold text-slate-400 block mb-1">العنوان بالتفصيل</label><input type="text" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black transition-colors" value={newBranch.address} onChange={e => setNewBranch({...newBranch, address: e.target.value})} /></div>
                  <div><label className="text-xs font-bold text-slate-400 block mb-1">المنطقة</label><input type="text" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black transition-colors" placeholder="مثال: الإسكندرية، القاهرة..." value={newBranch.region || ''} onChange={e => setNewBranch({...newBranch, region: e.target.value})} /></div>
                  <div className="grid grid-cols-2 gap-3"><div><label className="text-xs font-bold text-slate-400 block mb-1">Lat</label><input type="number" step="any" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none text-black font-mono text-sm" value={newBranch.location?.lat} onChange={e => setNewBranch(prev => ({ ...prev, location: { ...(prev.location || { lat: 0, lng: 0 }), lat: parseFloat(e.target.value) || 0 } }))} /></div><div><label className="text-xs font-bold text-slate-400 block mb-1">Lng</label><input type="number" step="any" className="w-full p-3 border rounded-xl font-mono text-sm outline-none focus:ring-2 focus:ring-blue-500" value={newBranch.location?.lng} onChange={e => setNewBranch(prev => ({ ...prev, location: { ...(prev.location || { lat: 0, lng: 0 }), lng: parseFloat(e.target.value) || 0 } }))} /></div></div>
                  <button type="submit" className="w-full bg-orange-600 text-white py-4 rounded-xl font-black shadow-lg hover:bg-orange-700 transition flex items-center justify-center gap-2"><Store size={18}/> حفظ بيانات الفرع</button>
              </form>
          </div>
          <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between"><h3 className="font-black text-slate-800 flex items-center gap-2"><Building size={20}/> الفروع المسجلة ({branches.length})</h3><button onClick={() => fileInputRef.current?.click()} className="bg-slate-900 text-white px-3 py-2 rounded-lg font-black text-xs flex items-center gap-2 hover:bg-black transition shadow-sm" disabled={isSyncing}><Upload size={14}/> {isSyncing ? 'جاري...' : 'استيراد (Excel)'}</button></div>
              <div className="overflow-x-auto max-h-[600px] custom-scrollbar"><table className="w-full text-right text-black"><thead className="bg-slate-100 border-b font-black sticky top-0 z-10 shadow-sm"><tr><th className="p-4">الفرع</th><th className="p-4">العنوان</th><th className="p-4">المنطقة</th><th className="p-4">الإجراءات</th></tr></thead><tbody className="divide-y divide-slate-100">{branches.map(b => (<tr key={b.id} className="hover:bg-slate-50 transition"><td className="p-4 font-black text-slate-900">{b.name}</td><td className="p-4 text-slate-600 text-xs">{b.address}</td><td className="p-4 text-slate-600 text-xs font-bold">{b.region || <span className="text-gray-300 italic">عام</span>}</td><td className="p-4 flex gap-2"><button onClick={() => {setEditingBranchId(b.id); setNewBranch({...b, location: b.location || { lat: 31.235, lng: 29.95 }});}} className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100"><Edit2 size={16}/></button><button onClick={() => deleteBranch(b.id)} className="p-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100"><Trash2 size={16}/></button></td></tr>))}</tbody></table></div>
          </div>
      </div>
      )}

      {activeTab === 'users' && (
        <div className="grid lg:grid-cols-3 gap-8 animate-fade-in text-black">
            <div className="bg-white rounded-2xl shadow-lg border-t-4 border-orange-500 h-fit overflow-hidden">
                {/* ... User Form ... */}
                <div className="p-6 border-b bg-slate-50 flex justify-between items-center"><h3 className="font-black text-xl text-slate-900 flex items-center gap-2">{editingUserId ? <UserCog size={24} className="text-blue-600"/> : <UserPlus size={24} className="text-orange-600"/>}{editingUserId ? 'تعديل مستخدم' : 'إضافة مستخدم جديد'}</h3>{editingUserId && <button onClick={() => {setEditingUserId(null); setNewUser({ role: UserRole.BRANCH_MANAGER, username: '', password: '', name: '', branchId: '', managedBranchIds: [], managedRegions: [], startLocation: { name: 'المخزن الرئيسي', lat: 31.235, lng: 29.95 } });}} className="text-xs text-red-500 font-bold bg-red-50 px-2 py-1 rounded hover:bg-red-100">إلغاء</button>}</div>
                <form onSubmit={handleSaveUser} className="p-6 space-y-4">
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">الاسم بالكامل</label><input type="text" required className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black transition-colors" value={newUser.name} onChange={e => setNewUser({...newUser, name: e.target.value})} placeholder="الاسم الكامل للموظف" /></div>
                    <div><label className="text-xs font-bold text-slate-400 block mb-1">اسم المستخدم</label><input type="text" required className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-mono" value={newUser.username} onChange={e => setNewUser({...newUser, username: e.target.value})} placeholder="username" /></div>
                    <div><label className="text-xs font-bold text-slate-400 block mb-1 flex justify-between">كلمة المرور {editingUserId && <span className="text-[10px] text-orange-500">(اتركه فارغاً للإبقاء على القديمة)</span>}</label><input type="text" className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-mono" value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})} placeholder={editingUserId ? "••••••" : "كلمة مرور جديدة"} /></div>
                    <div>
                        <label className="text-xs font-bold text-slate-400 block mb-1">الصلاحية</label>
                        <select 
                            className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-bold text-sm" 
                            value={newUser.roleId || roles.find(r => r.baseRole === newUser.role && r.isSystem)?.id || ''} 
                            onChange={(e) => {
                                const role = roles.find(r => r.id === e.target.value);
                                if (role) {
                                    setNewUser({...newUser, role: role.baseRole, roleId: role.id});
                                }
                            }}
                        >
                            <option value="" disabled>-- اختر الدور --</option>
                            {roles.map(r => (
                                <option key={r.id} value={r.id}>{r.name} {r.isSystem ? '(نظام)' : ''}</option>
                            ))}
                        </select>
                    </div>
                    {newUser.role === UserRole.BRANCH_MANAGER && (<div className="animate-fade-in"><label className="text-xs font-bold text-slate-400 block mb-1">الفرع المرتبط</label><select className="w-full p-3 border rounded-xl bg-gray-50 focus:bg-white outline-none focus:ring-2 focus:ring-orange-500 text-black font-bold text-sm" value={newUser.branchId || ''} onChange={(e) => setNewUser({...newUser, branchId: e.target.value})}><option value="" disabled>-- اختر الفرع --</option>{branches.map(b => (<option key={b.id} value={b.id}>{b.name}</option>))}</select></div>)}
                    {(newUser.role === UserRole.AREA_MANAGER || newUser.role === UserRole.INVENTORY_MANAGER || newUser.role === UserRole.DISTRIBUTION || newUser.role === UserRole.DELIVERY) && (
                        <div className="animate-fade-in space-y-3">
                            <div className="mb-2">
                                <label className="text-xs font-bold text-slate-400 block mb-1">المناطق</label>
                                <div className="flex flex-wrap gap-2">
                                    {uniqueRegions.length > 0 ? uniqueRegions.map(region => { 
                                        const isSelected = newUser.managedRegions?.includes(region); 
                                        return (
                                            <button 
                                                key={region} 
                                                type="button" 
                                                onClick={() => { 
                                                    const current = newUser.managedRegions || []; 
                                                    const updated = isSelected ? current.filter(r => r !== region) : [...current, region]; 
                                                    setNewUser({ ...newUser, managedRegions: updated }); 
                                                }} 
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${isSelected ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-slate-600 border-slate-200 hover:border-orange-300'}`}
                                            >
                                                {region}
                                            </button>
                                        ); 
                                    }) : <span className="text-xs text-gray-400">لا توجد مناطق معرفة</span>}
                                </div>
                            </div>
                            <label className="text-xs font-bold text-slate-400 block mb-1">الفروع الخاضعة للإشراف</label>
                            <div className="border border-gray-200 rounded-xl overflow-hidden">
                                <div 
                                    onClick={() => { 
                                        if (newUser.managedBranchIds?.length === branches.length) { 
                                            setNewUser({ ...newUser, managedBranchIds: [] }); 
                                        } else { 
                                            setNewUser({ ...newUser, managedBranchIds: branches.map(b => b.id) }); 
                                        } 
                                    }} 
                                    className="p-3 bg-gray-50 border-b border-gray-200 cursor-pointer flex items-center gap-2 hover:bg-gray-100 transition"
                                >
                                    {newUser.managedBranchIds?.length === branches.length ? <CheckSquare size={18} className="text-orange-600"/> : <Square size={18} className="text-gray-400"/>}
                                    <span className="text-xs font-black text-gray-700">تحديد الكل ({branches.length})</span>
                                </div>
                                <div className="max-h-40 overflow-y-auto custom-scrollbar p-2 space-y-1">
                                    {branches.map(b => { 
                                        const isSelected = newUser.managedBranchIds?.includes(b.id); 
                                        return (
                                            <div 
                                                key={b.id} 
                                                onClick={() => { 
                                                    const current = newUser.managedBranchIds || []; 
                                                    const updated = isSelected ? current.filter(id => id !== b.id) : [...current, b.id]; 
                                                    setNewUser({ ...newUser, managedBranchIds: updated }); 
                                                }} 
                                                className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition ${isSelected ? 'bg-orange-50' : 'hover:bg-gray-50'}`}
                                            >
                                                {isSelected ? <CheckSquare size={16} className="text-orange-500"/> : <Square size={16} className="text-gray-300"/>}
                                                <span className={`text-xs font-bold ${isSelected ? 'text-gray-900' : 'text-gray-500'}`}>{b.name}</span>
                                            </div>
                                        ) 
                                    })}
                                </div>
                            </div>
                        </div>
                    )}
                    <button type="submit" className={`w-full py-4 rounded-xl font-black shadow-lg transition flex items-center justify-center gap-2 text-white ${editingUserId ? 'bg-blue-600 hover:bg-blue-700' : 'bg-orange-600 hover:bg-orange-700'}`}>{editingUserId ? <Save size={18}/> : <UserPlus size={18}/>} {editingUserId ? 'حفظ التعديلات' : 'إضافة المستخدم'}</button>
                </form>
            </div>
            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between"><h3 className="font-black text-slate-800 flex items-center gap-2"><Users size={20}/> قائمة المستخدمين ({users.length})</h3></div>
                <div className="overflow-x-auto max-h-[600px] custom-scrollbar"><table className="w-full text-right text-black text-sm"><thead className="bg-slate-100 border-b font-black sticky top-0 z-10 shadow-sm text-slate-600 uppercase text-xs"><tr><th className="p-4">الاسم</th><th className="p-4">اسم الدخول</th><th className="p-4">الدور</th><th className="p-4">الفرع / التفاصيل</th><th className="p-4 text-center">إجراءات</th></tr></thead><tbody className="divide-y divide-slate-100">{users.map(u => (<tr key={u.id} className="hover:bg-slate-50 transition"><td className="p-4 font-bold text-slate-900">{u.name}</td><td className="p-4 font-mono text-slate-600">{u.username}</td><td className="p-4"><span className="px-2 py-1 rounded text-[10px] font-black uppercase bg-gray-100 text-gray-600">{u.role}</span></td><td className="p-4 text-xs font-bold text-slate-500">{u.role === UserRole.BRANCH_MANAGER ? (u.branchId ? branches.find(b => b.id === u.branchId)?.name || 'غير معروف' : '-') : (u.role === UserRole.AREA_MANAGER || u.role === UserRole.INVENTORY_MANAGER || u.role === UserRole.DISTRIBUTION || u.role === UserRole.DELIVERY) ? (u.managedBranchIds && u.managedBranchIds.length > 0 ? (u.managedBranchIds.length === branches.length ? <span className="text-green-600">جميع الفروع</span> : <span className="text-blue-600">{u.managedBranchIds.length} فروع</span>) : '-') : '-'}</td><td className="p-4 text-center"><button onClick={() => startEditUser(u)} className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition shadow-sm border border-blue-100"><Edit2 size={16}/></button></td></tr>))}</tbody></table></div>
            </div>
        </div>
      )}
      
      {activeTab === 'roles' && <RolesView />}
      
      {activeTab === 'distribution' && <DistributionView />}
      {activeTab === 'area' && <AreaManagerView />}
      {activeTab === 'inventory' && <InventoryView />}
      {activeTab === 'shortages' && <ShortageView />}
      
    </div>
  );
};

const StatCard = ({ title, value, icon, color }: { title: string, value: any, icon: any, color: string }) => {
    const colorClasses: Record<string, string> = {
        blue: "bg-blue-50 text-blue-600",
        green: "bg-green-50 text-green-600",
        red: "bg-red-50 text-red-600",
        orange: "bg-orange-50 text-orange-600"
    };
    return (
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
            <div className="flex justify-between items-start mb-2"><div className={`p-2 rounded-lg ${colorClasses[color]}`}>{icon}</div></div>
            <p className="text-slate-400 text-xs font-bold uppercase">{title}</p>
            <h3 className="text-2xl font-black text-slate-900">{value}</h3>
        </div>
    );
};

const TabButton = ({ id, label, icon, active, set }: { id: string, label: string, icon: React.ReactNode, active: string, set: (val: any) => void }) => (
    <button onClick={() => set(id)} className={`flex items-center gap-2 px-4 py-3 rounded-lg font-bold text-xs transition-all ${active === id ? 'bg-orange-600 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
        {icon}{label}
    </button>
);

export default AdminDashboard;

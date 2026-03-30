
// ... (imports remain the same)
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { RequestStatus, TransferRequest, Product, InventoryAuditStatus, UserRole, Branch } from '../types';
import { Search, Clock, CheckCircle, ArrowLeftRight, History, X, Archive, ShoppingCart, Plus, Trash, Send, Filter, FileText, CheckSquare, PackageCheck, Scan, Truck, Check, XOctagon, BellRing, Ban, AlertTriangle, PackageX, Snowflake, Calendar, Warehouse, Download, Edit2, HelpCircle, ChevronLeft, Sparkles, ShieldCheck, ShieldAlert, Store, Navigation2, CheckCheck, Lock, ListPlus, Square, RefreshCw, AlertOctagon, Loader2, ScanBarcode, ArrowDownLeft, MapPin, Navigation, ChevronDown, ChevronUp, Info, AlertCircle } from 'lucide-react';

const StatusBadge: React.FC<{ status: RequestStatus }> = ({ status }) => {
    const styles = {
        [RequestStatus.PENDING]: "bg-yellow-100 text-yellow-800",
        [RequestStatus.APPROVED]: "bg-blue-100 text-blue-800",
        [RequestStatus.DISTRIBUTION]: "bg-purple-100 text-purple-800",
        [RequestStatus.ASSIGNED]: "bg-indigo-100 text-indigo-800",
        [RequestStatus.PICKED_UP]: "bg-orange-100 text-orange-800",
        [RequestStatus.DELIVERED]: "bg-teal-100 text-teal-800",
        [RequestStatus.COMPLETED]: "bg-green-100 text-green-800",
        [RequestStatus.EXPIRED]: "bg-red-100 text-red-800",
        [RequestStatus.REJECTED]: "bg-red-100 text-red-800",
        [RequestStatus.CANCELLED]: "bg-gray-100 text-gray-600 line-through",
        [RequestStatus.AWAITING_AREA_APPROVAL]: "bg-amber-100 text-amber-800 border border-amber-200"
    };

    const labels = {
        [RequestStatus.PENDING]: "قيد الانتظار",
        [RequestStatus.APPROVED]: "تمت الموافقة",
        [RequestStatus.DISTRIBUTION]: "في التوزيع",
        [RequestStatus.ASSIGNED]: "مع المندوب",
        [RequestStatus.PICKED_UP]: "جاري التوصيل",
        [RequestStatus.DELIVERED]: "تم الصرف - بانتظار الاستلام",
        [RequestStatus.COMPLETED]: "مكتملة",
        [RequestStatus.EXPIRED]: "منتهية (وقت)",
        [RequestStatus.REJECTED]: "مرفوضة",
        [RequestStatus.CANCELLED]: "ملغاة",
        [RequestStatus.AWAITING_AREA_APPROVAL]: "بانتظار المنطقة"
    };

    return (
        <span className={`px-2 py-1 rounded-md text-[10px] font-black ${styles[status] || 'bg-gray-100 text-gray-800'}`}>
            {labels[status] || status}
        </span>
    );
};

const SimpleCountdownTimer: React.FC<{ targetDate?: number, createdAt: number, styleType?: 'default' | 'card' }> = ({ targetDate, createdAt, styleType = 'default' }) => {
  const [timeLeft, setTimeLeft] = useState('');
  const [timerState, setTimerState] = useState<'SAFE' | 'WARNING' | 'CRITICAL'>('SAFE');
  const [progress, setProgress] = useState(100);

  // Priority: Use provided targetDate (expiresAt) if available (e.g. reset after approval), 
  // otherwise fallback to strict 30 mins from creation.
  const strictTargetDate = useMemo(() => {
      if (targetDate) return targetDate;
      return createdAt + (30 * 60 * 1000);
  }, [targetDate, createdAt]);

  useEffect(() => {
      const update = () => {
          const now = Date.now();
          const diff = strictTargetDate - now;
          const totalDuration = 30 * 60 * 1000;
          
          if (diff <= 0) {
              setTimeLeft('00:00');
              setTimerState('CRITICAL');
              setProgress(0);
          } else {
              const mins = Math.floor(diff / 60000);
              const secs = Math.floor((diff % 60000) / 1000);
              setTimeLeft(`${mins}:${secs.toString().padStart(2, '0')}`);
              
              if (mins < 10) setTimerState('CRITICAL');
              else if (mins < 20) setTimerState('WARNING');
              else setTimerState('SAFE');
              
              const pct = Math.max(0, Math.min(100, (diff / totalDuration) * 100));
              setProgress(pct);
          }
      };
      update();
      const interval = setInterval(update, 1000);
      return () => clearInterval(interval);
  }, [strictTargetDate]);

  if (styleType === 'card') {
      const styles = {
          SAFE: { border: 'border-green-300', bg: 'bg-green-50/50', text: 'text-green-600', time: 'text-slate-700', bar: 'bg-green-500', label: 'وقت آمن (SAFE)' },
          WARNING: { border: 'border-yellow-400', bg: 'bg-yellow-50', text: 'text-yellow-700', time: 'text-yellow-900', bar: 'bg-yellow-500', label: 'انتبه للوقت (WARNING)' },
          CRITICAL: { border: 'border-red-300', bg: 'bg-red-50', text: 'text-red-600', time: 'text-red-700', bar: 'bg-red-500', label: 'وقت حرج (CRITICAL)' }
      };
      
      const currentStyle = styles[timerState];

      return (
        <div className={`flex flex-col items-center justify-center border-2 rounded-xl px-4 py-2 w-full transition-colors duration-500 ${currentStyle.border} ${currentStyle.bg}`}>
            <span className={`text-[10px] font-black uppercase mb-1 ${currentStyle.text}`}>{currentStyle.label}</span>
            <div className="flex items-center gap-1">
                <span className={`text-3xl font-black font-mono leading-none ${currentStyle.time}`}>{timeLeft}</span>
                <Clock size={16} className={`${currentStyle.text} ${timerState === 'CRITICAL' ? 'animate-pulse' : ''}`} />
            </div>
            {/* Progress Bar Visual */}
            <div className="w-full h-2 bg-gray-200/50 rounded-full mt-2 overflow-hidden">
                <div className={`h-full rounded-full transition-all duration-1000 ${currentStyle.bar}`} style={{width: `${progress}%`}}></div>
            </div>
        </div>
      )
  }

  return (
      <span className={`font-mono font-bold text-xs ${timeLeft === '00:00' ? 'text-red-500' : 'text-orange-600'}`}>
          {timeLeft === '00:00' ? 'منتهية' : timeLeft}
      </span>
  );
};

interface IncomingRequestCardProps { 
    req: TransferRequest; 
    product: Product | undefined; 
    requesterBranchName: string; 
    onApprove: (id: string, issueNum: string, qty: number) => void; 
    onReject: (id: string) => void; 
}

const IncomingRequestCard: React.FC<IncomingRequestCardProps> = ({ 
    req, 
    product, 
    requesterBranchName, 
    onApprove, 
    onReject 
}) => {
    const [issuedQty, setIssuedQty] = useState(req.quantity);
    const [issueNum, setIssueNum] = useState('');
    const [barcodeInput, setBarcodeInput] = useState('');
    const [barcodeStatus, setBarcodeStatus] = useState<'IDLE' | 'MATCH' | 'MISMATCH'>('IDLE');
    
    // Check overdue status (> 15 mins)
    const [isOverdue, setIsOverdue] = useState(false);

    useEffect(() => {
        const check = () => setIsOverdue((Date.now() - req.createdAt) > (15 * 60 * 1000));
        check();
        const timer = setInterval(check, 30000);
        return () => clearInterval(timer);
    }, [req.createdAt]);

    const handleBarcodeChange = (val: string) => {
        setBarcodeInput(val);
        if (!val) {
            setBarcodeStatus('IDLE');
            return;
        }
        if (product && product.barcode && val === product.barcode) {
            setBarcodeStatus('MATCH');
        } else if (product && product.code === val) {
             setBarcodeStatus('MATCH'); // Allow code match too
        } else {
            setBarcodeStatus('MISMATCH');
        }
    };

    const handlePreApprove = () => {
        if (!issueNum) {
            alert('الرجاء إدخال رقم إذن الصرف');
            return;
        }
        // Trigger parent confirmation modal
        onApprove(req.id, issueNum, issuedQty);
    };

    return (
        <div className={`bg-white border-2 rounded-[1.5rem] p-5 shadow-xl relative overflow-hidden animate-fade-in hover:shadow-2xl transition-all group ${isOverdue ? 'border-red-500 shadow-red-100 ring-2 ring-red-200' : 'border-orange-500'}`}>
            
            {/* Overdue Badge */}
            {isOverdue && (
                <div className="absolute top-0 right-0 bg-red-600 text-white text-[10px] px-3 py-1 rounded-bl-xl font-black z-20 flex items-center gap-1 animate-pulse">
                    <AlertCircle size={12} />
                    تأخر في الرد (15+ دقيقة)
                </div>
            )}

            <div className="flex flex-col md:flex-row items-stretch gap-4">
                
                {/* Right Side: Details & Inputs (Flex-1) */}
                <div className="flex-1 flex flex-col justify-between order-2 md:order-1">
                    {/* Header Info */}
                    <div>
                        <div className="flex justify-between items-start">
                            <div className="w-full text-right">
                                <p className="text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1 justify-end">
                                    <span className="font-mono text-[10px] opacity-70">{new Date(req.createdAt).toLocaleDateString('en-GB')}</span>
                                    <span>طلب وارد من: <span className="text-slate-600 font-black">({requesterBranchName})</span></span>
                                </p>
                                <div className="flex items-center justify-end gap-3 mb-1">
                                    <span className="bg-black text-white text-[10px] px-2 py-1 rounded-lg font-black">الكمية المطلوبة: {req.quantity}</span>
                                    <h2 className="text-2xl font-black text-slate-900 leading-none">{product?.name}</h2>
                                </div>
                                <p className="text-[10px] font-mono font-bold text-slate-400 text-right">CODE: {product?.code}</p>
                            </div>
                        </div>
                    </div>

                    {/* Inputs Row - Dark Style - RTL Ordered (Qty -> Issue -> Barcode) */}
                    <div className="grid grid-cols-12 gap-3 mt-6 items-end">
                        
                        {/* Quantity (Rightmost in RTL) */}
                        <div className="col-span-3">
                            <label className="text-[10px] font-black text-slate-500 mb-1 block text-right">الكمية المصروفة (تعديل)</label>
                            <input 
                                type="number" 
                                className="w-full bg-slate-900 text-white text-center font-black text-2xl p-2.5 rounded-lg outline-none border-2 border-slate-700 focus:border-orange-500 transition-all shadow-inner"
                                value={issuedQty}
                                onChange={(e) => setIssuedQty(Math.min(req.quantity, Math.max(1, parseInt(e.target.value) || 0)))}
                            />
                        </div>

                        {/* Issue Number (Middle) */}
                        <div className="col-span-5">
                            <label className="text-[10px] font-black text-slate-500 mb-1 block text-right">رقم إذن الصرف</label>
                            <div className="relative">
                                <input 
                                    type="text" 
                                    className="w-full bg-slate-900 text-white text-right font-bold text-sm p-3 rounded-lg outline-none border-2 border-slate-700 focus:border-orange-500 transition-all placeholder-slate-500 shadow-inner"
                                    placeholder="رقم الإذن"
                                    value={issueNum}
                                    onChange={(e) => setIssueNum(e.target.value)}
                                />
                                <FileText className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16}/>
                            </div>
                        </div>

                        {/* Barcode (Leftmost) */}
                        <div className="col-span-4">
                            <label className="text-[10px] font-black text-slate-500 mb-1 block text-right">تأكيد بالباركود</label>
                            <div className="relative">
                                <input 
                                    type="text" 
                                    className={`w-full bg-slate-900 text-white text-right font-bold text-sm p-3 rounded-lg outline-none border-2 transition-all placeholder-slate-500 shadow-inner ${barcodeStatus === 'MATCH' ? 'border-green-500' : (barcodeStatus === 'MISMATCH' ? 'border-red-500' : 'border-slate-700 focus:border-blue-500')}`}
                                    placeholder="امسح الصنف..."
                                    value={barcodeInput}
                                    onChange={(e) => handleBarcodeChange(e.target.value)}
                                />
                                <ScanBarcode className={`absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${barcodeStatus === 'MATCH' ? 'text-green-500' : 'text-slate-500'}`} size={16}/>
                            </div>
                        </div>

                    </div>
                </div>

                {/* Left Side: Timer & Actions (Flex-Initial) */}
                <div className="flex items-center gap-3 order-1 md:order-2 md:pl-2 shrink-0">
                     
                     {/* Timer Box */}
                     <div className="w-36">
                          <SimpleCountdownTimer targetDate={req.expiresAt} createdAt={req.createdAt} styleType="card" />
                     </div>

                     {/* Actions Column */}
                     <div className="flex flex-col gap-2 w-32">
                        <button 
                            onClick={handlePreApprove}
                            className="w-full bg-[#e65100] text-white hover:bg-orange-700 py-3 rounded-xl font-black text-sm transition-all flex items-center justify-center gap-2 shadow-md active:scale-95"
                        >
                            <CheckSquare size={18} /> تأكيد الصرف
                        </button>
                        <button 
                            onClick={() => onReject(req.id)}
                            className="w-full bg-white border-2 border-red-100 text-red-600 hover:bg-red-50 hover:border-red-200 py-3 rounded-xl font-black text-sm transition-all flex items-center justify-center gap-2 active:scale-95 shadow-sm"
                        >
                            <X size={18} /> رفض
                        </button>
                     </div>
                </div>

            </div>
        </div>
    );
};

const BranchView: React.FC = () => {
  const { currentUser, users, products, requests, branches, stocks, shortageReports, createRequest, createBulkRequest, updateRequestQuantity, approveRequest, rejectRequest, confirmReception, cancelRequest, deleteRequest, reportShortage, archiveShortageNotification, addNotification, systemConfig, searchProductStock, loadArchivedData } = useStore();
  const [activeTab, setActiveTab] = useState<'search' | 'incoming' | 'history' | 'drivers'>('search');
  const [isPendingExpanded, setIsPendingExpanded] = useState(true);
  
  const [searchCode, setSearchCode] = useState('');
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [foundProduct, setFoundProduct] = useState<Product | null>(null);
  const [foundProductStock, setFoundProductStock] = useState<number>(0); 
  const [availableSourceBranches, setAvailableSourceBranches] = useState<{id: string, name: string, qty: number, distance: number, region?: string}[]>([]);
  const [isSearchingStock, setIsSearchingStock] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  
  const [requestQuantity, setRequestQuantity] = useState<number>(1);
  const [cart, setCart] = useState<{product: Product, quantity: number, targetBranchId: string, targetBranchName: string}[]>([]);

  // Bulk Selection State
  const [bulkSelection, setBulkSelection] = useState<{product: Product, qty: number}[]>([]);

  const [incomingFilter, setIncomingFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [receiptNumbers, setReceiptNumbers] = useState<{[key:string]: string}>({});
  const [requestToCancel, setRequestToCancel] = useState<string | null>(null);
  const [isShortageModalOpen, setIsShortageModalOpen] = useState(false);
  const [shortageQty, setShortageQty] = useState(1);

  // History Filter
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  
  // Incoming Filter State
  const [incomingStatusFilter, setIncomingStatusFilter] = useState<string>('ALL');
  const [showArchiveIncoming, setShowArchiveIncoming] = useState<boolean>(false);
  const [showArchiveHistory, setShowArchiveHistory] = useState<boolean>(false);
  const [isLoadingArchive, setIsLoadingArchive] = useState<boolean>(false);

  const handleLoadArchive = async () => {
      if (!dateFrom) {
          addNotification("يرجى تحديد تاريخ البداية على الأقل", "warning");
          return;
      }
      setIsLoadingArchive(true);
      try {
          const start = new Date(dateFrom).setHours(0,0,0,0);
          const end = dateTo ? new Date(dateTo).setHours(23,59,59,999) : new Date().getTime();
          await loadArchivedData(start, end, currentUser.branchId);
          setShowArchiveIncoming(true);
          setShowArchiveHistory(true);
      } catch (e) {
          console.error(e);
      } finally {
          setIsLoadingArchive(false);
      }
  };

  // New Modals State
  const [editQuantityModal, setEditQuantityModal] = useState<{id: string, qty: number} | null>(null);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<string | null>(null);
  
  // Rejection Modal Only (Approval handled inline now)
  const [rejectionModal, setRejectionModal] = useState<{id: string, product: string} | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Confirmation Issue Modal (Global)
  const [confirmIssueModal, setConfirmIssueModal] = useState<{reqId: string, issueNum: string, qty: number, productName: string} | null>(null);

  // Audio & Visual Notification State
  const notifiedOverdueIds = useRef<Set<string>>(new Set());

  if (!currentUser || !currentUser.branchId) return <div>خطأ في الصلاحيات</div>;

  // ... (Helper functions remain unchanged)
  const getDistanceKm = (loc1: {lat: number, lng: number}, loc2: {lat: number, lng: number}) => {
    if (!loc1 || !loc2) return 0;
    const R = 6371; 
    const dLat = (loc2.lat - loc1.lat) * (Math.PI / 180);
    const dLon = (loc2.lng - loc1.lng) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(loc1.lat * (Math.PI / 180)) * Math.cos(loc2.lat * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const d = R * c; 
    return d;
  };

  const filterByDate = (req: TransferRequest) => {
      if (!dateFrom && !dateTo) return true;
      const reqDate = new Date(req.createdAt);
      const start = dateFrom ? new Date(dateFrom) : null;
      const end = dateTo ? new Date(dateTo) : null;
      
      if (start) start.setHours(0, 0, 0, 0);
      if (end) end.setHours(23, 59, 59, 999);

      if (start && reqDate < start) return false;
      if (end && reqDate > end) return false;
      return true;
  };

  // Only show PENDING requests to the branch manager (AWAITING_AREA_APPROVAL are hidden)
  const allPendingIncomingRequests = requests.filter(
    r => r.targetBranchId === currentUser.branchId && r.status === RequestStatus.PENDING
  );

  // --- AUDIBLE ALERT SYSTEM FOR OVERDUE REQUESTS (>15 MINS) ---
  useEffect(() => {
      const checkOverdue = () => {
          const now = Date.now();
          const threshold = 15 * 60 * 1000; // 15 Minutes
          let hasNewOverdue = false;

          allPendingIncomingRequests.forEach(req => {
              if ((now - req.createdAt) > threshold) {
                  // If we haven't alerted for this specific request ID yet
                  if (!notifiedOverdueIds.current.has(req.id)) {
                      notifiedOverdueIds.current.add(req.id);
                      hasNewOverdue = true;
                  }
              }
          });

          if (hasNewOverdue) {
              // Play Alert Sound
              try {
                  const audio = new Audio('https://assets.mixkit.co/sfx/preview/mixkit-alarm-digital-clock-beep-989.mp3');
                  audio.volume = 1.0;
                  
                  const playPromise = audio.play();
                  
                  if (playPromise !== undefined) {
                      playPromise.catch(error => {
                          console.warn("Audio play blocked by browser policy:", error);
                          // Show a more persistent toast if audio fails
                          addNotification("⚠️ تنبيه: يوجد طلبات واردة متأخرة جداً! (تم حجب الصوت)", "error");
                      });
                  }
                  
                  addNotification("⚠️ تنبيه هام: يوجد طلبات واردة معلقة لأكثر من 15 دقيقة!", "error");
              } catch (e) {
                  console.error("Audio Alert Error", e);
              }
          }
      };

      // Check immediately and then every 30 seconds
      checkOverdue();
      const interval = setInterval(checkOverdue, 30000);
      
      return () => clearInterval(interval);
  }, [allPendingIncomingRequests, addNotification]);

  const pendingIncomingRequests = allPendingIncomingRequests.filter(r => {
      if(!incomingFilter) return true;
      const prodName = (products.find(p => p.code === r.productCode)?.name || '').toLowerCase();
      return prodName.includes(incomingFilter.toLowerCase()) || (r.productCode || '').includes(incomingFilter);
  }).filter(filterByDate);

  // ... (Rest of component code)
  // ALL Incoming requests (For the table) - With Status Filtering
  const allIncomingHistory = requests
    .filter(r => r.targetBranchId === currentUser.branchId)
    .filter(r => incomingStatusFilter === 'ALL' || r.status === incomingStatusFilter)
    .filter(r => {
        if (!dateFrom && !dateTo && !showArchiveIncoming) {
            return r.createdAt > Date.now() - (48 * 60 * 60 * 1000);
        }
        return filterByDate(r);
    })
    .sort((a,b) => b.createdAt - a.createdAt);

  const outgoingRequests = requests.filter(r => r.requesterBranchId === currentUser.branchId && (r.status === RequestStatus.PENDING || r.status === RequestStatus.AWAITING_AREA_APPROVAL || r.status === RequestStatus.APPROVED || r.status === RequestStatus.DELIVERED)).filter(filterByDate);
  
  // HISTORY FILTER LOGIC (UPDATED)
  const historyRequests = requests.filter(r => {
      const isMyRequest = r.requesterBranchId === currentUser.branchId;
      // Include ALL terminal statuses + check for Status Filter
      const isTerminal = [
          RequestStatus.COMPLETED, 
          RequestStatus.REJECTED, 
          RequestStatus.EXPIRED, 
          RequestStatus.CANCELLED
      ].includes(r.status);
      
      const matchesStatusFilter = historyStatusFilter === 'ALL' || r.status === historyStatusFilter;

      return isMyRequest && isTerminal && matchesStatusFilter;
  }).filter(r => {
      if (!dateFrom && !dateTo && !showArchiveHistory) {
          return r.createdAt > Date.now() - (48 * 60 * 60 * 1000);
      }
      return filterByDate(r);
  });

  const resolvedShortages = shortageReports.filter(r => r.requesterBranchId === currentUser.branchId && r.status === 'RESOLVED' && !r.archivedByRequester);

  // ... (Handle search and selection logic remains unchanged)
  const handleSearch = () => {
    if (systemConfig.isSystemPaused) {
        addNotification("النظام متوقف حالياً للصيانة، لا يمكن إجراء بحث.", "error");
        return;
    }
    const rawTerm = searchCode.trim();
    if (!rawTerm) {
        setSearchResults([]);
        return;
    }

    const escapedTerm = rawTerm.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    const regexPattern = escapedTerm.replace(/\*/g, '.*');
    
    try {
        const regex = new RegExp(regexPattern, 'i');
        const matches = products.filter(p => 
            regex.test(p.name) || 
            regex.test(p.code) || 
            regex.test(p.barcode)
        );

        if (matches.length === 1) {
            setSearchResults(matches);
        } else if (matches.length > 1) {
            setSearchResults(matches);
            setFoundProduct(null);
        } else {
            addNotification('صنف غير موجود', 'error');
            setFoundProduct(null);
            setSearchResults([]);
        }
    } catch (e) {
        const term = rawTerm.toLowerCase();
        const matches = products.filter(p => 
            p.name.toLowerCase().includes(term) || 
            p.code.toLowerCase().includes(term) || 
            p.barcode.toLowerCase().includes(term)
        );
        setSearchResults(matches);
    }
  };

  const selectProduct = async (prod: Product) => {
    const myBranch = branches.find(b => b.id === currentUser.branchId);
    if (!myBranch) return;

    setSearchResults([]);
    setFoundProduct(prod);
    setIsSearchingStock(true);

    try {
        const productStocks = await searchProductStock(prod.code);
        const busyBranches = new Set(requests.filter(r => 
            r.productCode === prod.code && 
            (r.status === RequestStatus.PENDING || 
             r.status === RequestStatus.AWAITING_AREA_APPROVAL ||
             r.status === RequestStatus.APPROVED ||
             r.status === RequestStatus.DELIVERED)
        ).map(r => r.requesterBranchId));

        // EXCLUDE REJECTED AND EXPIRED BRANCHES
       const HOURS_LIMIT = 20;
        const now = Date.now();
        const limitTime = now - HOURS_LIMIT * 60 * 60 * 1000;

        const alreadyRequestedFrom = new Set(requests.filter(r => 
            r.requesterBranchId === currentUser.branchId &&
            r.productCode === prod.code && 
            (r.status === RequestStatus.PENDING || 
             r.status === RequestStatus.AWAITING_AREA_APPROVAL ||
             r.status === RequestStatus.APPROVED ||
             r.status === RequestStatus.DELIVERED ||
             r.status === RequestStatus.REJECTED
            ) &&
            new Date(r.createdAt).getTime() >= limitTime
        ).map(r => r.targetBranchId));

        const myRegion = myBranch.region;

        const available = productStocks
            .filter(s => {
                if (s.branchId === currentUser.branchId) return false;
                if (s.quantity <= 0) return false;
                const targetBranch = branches.find(b => b.id === s.branchId);
                // Allow matching if Same Region OR Target has NO region (Global)
                if (myRegion && targetBranch?.region && targetBranch.region !== myRegion) {
                    return false;
                }
                return !busyBranches.has(s.branchId) && !alreadyRequestedFrom.has(s.branchId);
            })
            .map(s => {
                const branch = branches.find(b => b.id === s.branchId);
                return {
                    id: s.branchId,
                    name: branch?.name || 'فرع غير معروف',
                    qty: s.quantity,
                    distance: getDistanceKm(myBranch.location, branch?.location || {lat: 0, lng: 0}),
                    region: branch?.region
                };
            })
            .sort((a, b) => a.distance - b.distance);

        setAvailableSourceBranches(available);
        setFoundProductStock(available.reduce((sum, b) => sum + b.qty, 0));
        setRequestQuantity(1);
    } catch (e) {
        addNotification("فشل البحث في المخزون. تأكد من الاتصال بالانترنت", "error");
    } finally {
        setIsSearchingStock(false);
    }
  };

  // ... (fulfillmentPlan logic remains unchanged)
  const fulfillmentPlan = useMemo(() => {
    if (!foundProduct || requestQuantity <= 0) return [];
    
    const singleSourceCandidate = availableSourceBranches.find(b => b.qty >= requestQuantity);

    if (singleSourceCandidate) {
        return [{ 
            branchId: singleSourceCandidate.id, 
            name: singleSourceCandidate.name, 
            qty: requestQuantity, 
            distance: singleSourceCandidate.distance,
            isFull: true 
        }];
    }

    let remaining = requestQuantity;
    const plan: {branchId: string, name: string, qty: number, distance: number, isFull: boolean}[] = [];
    
    for (const b of availableSourceBranches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, b.qty);
        plan.push({ 
            branchId: b.id, 
            name: b.name, 
            qty: take, 
            distance: b.distance,
            isFull: false 
        });
        remaining -= take;
    }
    
    return plan;
  }, [foundProduct, requestQuantity, availableSourceBranches]);

  // ... (Cart handlers remain unchanged)
  const handleReportDirectShortage = () => { if(foundProduct) { setShortageQty(1); setIsShortageModalOpen(true); } };
  const confirmShortageReport = () => { if (foundProduct && shortageQty > 0) { reportShortage(currentUser.branchId!, foundProduct.code, shortageQty); setFoundProduct(null); setSearchCode(''); setIsShortageModalOpen(false); } };
  const addToCart = () => { if (foundProduct && fulfillmentPlan.length > 0) { let currentCart = [...cart]; fulfillmentPlan.forEach(p => { const existingIdx = currentCart.findIndex(item => item.product.code === foundProduct.code && item.targetBranchId === p.branchId); if (existingIdx > -1) { currentCart[existingIdx].quantity += p.qty; } else { currentCart.push({ product: foundProduct, quantity: p.qty, targetBranchId: p.branchId, targetBranchName: p.name }); } }); setCart(currentCart); setFoundProduct(null); setSearchCode(''); setRequestQuantity(1); setAvailableSourceBranches([]); addNotification("تم إضافة الصنف للسلة بناءً على التوزيع الأمثل للفروع الأقرب.", 'success'); } else { addNotification("لا توجد فروع تتوفر لديها الكمية المطلوبة حالياً.", 'error'); } };
  const addToCartFromShortage = (reportId: string, productCode: string, quantity: number) => { const prod = products.find(p => p.code === productCode); if(prod) { const existing = cart.find(item => item.product.code === productCode && item.targetBranchId === 'MAIN_WAREHOUSE'); if (existing) { setCart(cart.map(item => (item.product.code === productCode && item.targetBranchId === 'MAIN_WAREHOUSE') ? { ...item, quantity: item.quantity + quantity } : item )); } else { setCart([...cart, { product: prod, quantity: quantity, targetBranchId: 'MAIN_WAREHOUSE', targetBranchName: 'المخزن الرئيسي' }]); } archiveShortageNotification(reportId); addNotification('تم إضافة الصنف المتوفر للسلة بنجاح. يرجى إرسال الطلب الآن ليتم توجيهه للمخزن.', 'success'); } };
  const removeFromCart = (code: string, targetId: string) => { setCart(cart.filter(item => !(item.product.code === code && item.targetBranchId === targetId))); };

  const handleSendAllRequests = () => {
    if (systemConfig.isSystemPaused) {
        addNotification("النظام متوقف حالياً للصيانة.", "error");
        return;
    }
    if (cart.length === 0) return;
    const items = cart.map(c => ({ 
        productCode: c.product.code, 
        quantity: c.quantity, 
        targetBranchId: c.targetBranchId 
    }));
    createBulkRequest(currentUser.branchId!, items);
    setCart([]);
  };

  const handleConfirmReception = (requestId: string) => { const receiptNum = receiptNumbers[requestId]; if(!receiptNum) return addNotification("الرجاء إدخال رقم استلام الإذن", 'warning'); confirmReception(requestId, receiptNum); };
  const initiateCancel = (reqId: string) => { setRequestToCancel(reqId); };
  const confirmCancelAction = () => { if(requestToCancel) { cancelRequest(requestToCancel); setRequestToCancel(null); } };
  const handleDeleteHistory = (reqId: string) => { setDeleteConfirmModal(reqId); };
  const confirmDeleteHistory = () => { if (deleteConfirmModal && deleteRequest) { deleteRequest(deleteConfirmModal); setDeleteConfirmModal(null); } };
  const DateFilterControl = () => ( <div className="flex items-center gap-1 bg-gray-50 p-1.5 rounded border border-gray-200 text-xs"> <Calendar size={14} className="text-gray-500" /> <span className="hidden sm:inline text-gray-500 font-bold">التاريخ:</span> <input type="date" className="w-24 p-1 border rounded outline-none text-black bg-white" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /> <span className="text-gray-400">-</span> <input type="date" className="w-24 p-1 border rounded outline-none text-black bg-white" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /> {(dateFrom || dateTo) && <button onClick={() => {setDateFrom(''); setDateTo('');}} className="text-red-500 hover:text-red-700"><X size={14} /></button>} </div> );

  const myBranch = branches.find(b => b.id === currentUser.branchId);

  const handleInlineApproval = (id: string, issueNum: string, qty: number) => {
      const req = requests.find(r => r.id === id);
      const prod = products.find(p => p.code === req?.productCode);
      setConfirmIssueModal({
          reqId: id,
          issueNum,
          qty,
          productName: prod?.name || 'Unknown'
      });
  };

  const handleFinalConfirmIssue = () => {
      if (confirmIssueModal) {
          approveRequest(confirmIssueModal.reqId, confirmIssueModal.issueNum, confirmIssueModal.qty);
          setConfirmIssueModal(null);
      }
  };

  const handleRejection = () => {
      if(rejectionModal && rejectionReason) {
          rejectRequest(rejectionModal.id, rejectionReason);
          setRejectionModal(null);
          setRejectionReason('');
      }
  };

  // --- NEW HANDLER FOR RETRYING FAILED REQUESTS ---
  const handleRetryRequest = (req: TransferRequest) => {
      const prod = products.find(p => p.code === req.productCode);
      if (prod) {
          selectProduct(prod); // Reuse existing logic to search stock
          setActiveTab('search');
          addNotification("تم استدعاء بيانات الطلب للمراجعة وإعادة الإرسال", "info");
      }
  };

  const handleManualRefresh = async () => {
      setIsRefreshing(true);
      const delay = (ms: number) => new Promise(res => setTimeout(res, ms));
      try {
          if (foundProduct) {
              await selectProduct(foundProduct);
          } else if (searchCode) {
              handleSearch();
              await delay(500);
          } else {
              await delay(800);
          }
          addNotification("تم تحديث البيانات", "success");
      } catch (error) {
          console.error(error);
          addNotification("حدث خطأ أثناء التحديث", "error");
      } finally {
          setIsRefreshing(false);
      }
  };

  return (
    <div className="space-y-6 relative">
      
      {/* --- GLOBAL CONFIRMATION MODAL --- */}
      {confirmIssueModal && (
        <div className="fixed inset-0 bg-black/80 z-[9999] flex items-start justify-center pt-10 p-4 backdrop-blur-md animate-fade-in">
            <div className="bg-white rounded-[2rem] shadow-2xl p-8 max-w-lg w-full border-t-[12px] border-green-500 relative transform transition-all scale-100 flex flex-col gap-6">
                <button 
                    onClick={() => setConfirmIssueModal(null)} 
                    className="absolute top-4 left-4 p-2 bg-slate-100 rounded-full text-slate-500 hover:bg-red-100 hover:text-red-500 transition"
                >
                    <X size={24} />
                </button>

                <div className="text-center">
                    <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center text-green-600 mx-auto mb-4 shadow-inner">
                        <CheckSquare size={48} />
                    </div>
                    <h3 className="text-3xl font-black text-slate-900 mb-2">تأكيد عملية الصرف</h3>
                    <p className="text-slate-500 font-bold text-lg">هل أنت متأكد من صحة البيانات المدخلة؟</p>
                </div>

                <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 space-y-4">
                    <div className="flex justify-between items-center border-b border-slate-200 pb-3">
                        <span className="text-slate-400 font-bold text-sm">الصنف</span>
                        <span className="text-slate-900 font-black text-xl">{confirmIssueModal.productName}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-slate-200 pb-3">
                        <span className="text-slate-400 font-bold text-sm">الكمية المصروفة</span>
                        <span className="text-green-600 font-black text-3xl">{confirmIssueModal.qty}</span>
                    </div>
                    <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold text-sm">رقم إذن الصرف</span>
                        <span className="text-slate-900 font-mono font-black text-2xl tracking-widest">{confirmIssueModal.issueNum}</span>
                    </div>
                </div>

                <div className="flex gap-4 pt-2">
                    <button 
                        onClick={handleFinalConfirmIssue} 
                        className="flex-1 bg-green-600 text-white py-4 rounded-2xl font-black text-xl shadow-xl hover:bg-green-700 hover:shadow-green-500/30 transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                        <Check size={28} />
                        نعم، اعتمد الصرف
                    </button>
                    <button 
                        onClick={() => setConfirmIssueModal(null)} 
                        className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black text-xl hover:bg-slate-200 transition-all active:scale-95"
                    >
                        مراجعة
                    </button>
                </div>
            </div>
        </div>
      )}

      {/* --- FLOATING INCOMING REQUESTS CENTER (GLOBAL) --- */}
      {pendingIncomingRequests.length > 0 && (
        <div className={`fixed top-20 left-4 right-4 z-50 transition-all duration-500 ease-in-out ${isPendingExpanded ? 'translate-y-0' : 'translate-y-[-100%] pt-20'}`}>
            <div className={`bg-white/95 backdrop-blur-md shadow-2xl border-t-8 border-orange-500 rounded-b-2xl overflow-hidden max-w-5xl mx-auto transition-all ${isPendingExpanded ? 'shadow-orange-500/20' : 'shadow-none'}`}>
                {/* Header Toggle */}
                <div 
                    className="bg-slate-900 text-white p-3 flex justify-between items-center cursor-pointer hover:bg-slate-800 transition-colors"
                    onClick={() => setIsPendingExpanded(!isPendingExpanded)}
                >
                    <div className="flex items-center gap-3">
                        <div className="relative">
                            <BellRing className="text-orange-500 animate-pulse" size={24} />
                            <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] w-4 h-4 flex items-center justify-center rounded-full font-black border border-slate-900">{pendingIncomingRequests.length}</span>
                        </div>
                        <div>
                            <h3 className="font-black text-sm text-white leading-none">طلبات واردة عاجلة</h3>
                            <p className="text-[10px] text-slate-400 mt-0.5 font-bold">يرجى اتخاذ إجراء فوري</p>
                        </div>
                    </div>
                    {isPendingExpanded ? <ChevronUp size={20} className="text-slate-400"/> : <ChevronDown size={20} className="text-slate-400"/>}
                </div>

                {/* Collapsible Content */}
                {isPendingExpanded && (
                    <div className="p-4 bg-slate-100 max-h-[60vh] overflow-y-auto custom-scrollbar space-y-4 shadow-inner">
                        {pendingIncomingRequests.map(req => {
                            const prod = products.find(p => p.code === req.productCode);
                            const fromBranch = branches.find(b => b.id === req.requesterBranchId);
                            return (
                                <IncomingRequestCard 
                                    key={req.id} 
                                    req={req} 
                                    product={prod} 
                                    requesterBranchName={fromBranch?.name || 'غير معروف'}
                                    onApprove={handleInlineApproval}
                                    onReject={(id) => setRejectionModal({ id, product: prod?.name || '' })}
                                />
                            );
                        })}
                    </div>
                )}
            </div>
            {/* Peek Handle when collapsed (Optional visual cue) */}
            {!isPendingExpanded && (
                <div 
                    className="absolute top-[calc(100%-10px)] left-1/2 -translate-x-1/2 bg-orange-600 text-white px-6 py-1 rounded-b-xl cursor-pointer shadow-lg z-[-1] hover:pt-2 transition-all flex items-center gap-2 text-xs font-black"
                    onClick={() => setIsPendingExpanded(true)}
                >
                    <BellRing size={12} className="animate-bounce" />
                    لديك {pendingIncomingRequests.length} طلبات معلقة
                </div>
            )}
        </div>
      )}

      {/* ... (Rest of component including Tabs, Search, History etc. - identical to previous) ... */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="flex bg-white rounded-lg shadow overflow-hidden flex-1 flex-wrap">
            <button onClick={() => setActiveTab('search')} className={`flex-1 min-w-[120px] py-4 flex items-center justify-center gap-2 font-bold transition ${activeTab === 'search' ? 'bg-orange-600 text-white' : 'text-gray-900 hover:bg-orange-50'}`}><Search size={20} /> طلب جديد / جاري</button>
            <button onClick={() => setActiveTab('incoming')} className={`flex-1 min-w-[120px] py-4 flex items-center justify-center gap-2 font-bold transition ${activeTab === 'incoming' ? 'bg-orange-600 text-white' : 'text-gray-900 hover:bg-orange-50'}`}><ArrowLeftRight size={20} /> سجل الوارد</button>
            <button onClick={() => setActiveTab('history')} className={`flex-1 min-w-[120px] py-4 flex items-center justify-center gap-2 font-bold transition ${activeTab === 'history' ? 'bg-orange-600 text-white' : 'text-gray-900 hover:bg-orange-50'}`}><History size={20} /> سجل الطلبات</button>
        </div>
        <button 
            onClick={handleManualRefresh} 
            disabled={isRefreshing}
            className={`bg-white text-slate-700 hover:text-orange-600 px-6 py-4 rounded-lg shadow font-bold flex items-center justify-center gap-2 transition-colors border border-transparent hover:border-orange-200 ${isRefreshing ? 'opacity-75 cursor-wait' : ''}`}
            title="تحديث البيانات"
        >
            <RefreshCw size={20} className={isRefreshing ? "animate-spin" : ""} />
            <span className="hidden sm:inline">{isRefreshing ? 'جاري التحديث...' : 'تحديث'}</span>
        </button>
      </div>

      {activeTab === 'search' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {systemConfig.isSystemPaused && (
                <div className="bg-red-600 text-white p-6 rounded-2xl shadow-xl animate-pulse flex flex-col items-center justify-center text-center">
                    <AlertOctagon size={48} className="mb-2" />
                    <h3 className="text-2xl font-black mb-1">النظام متوقف مؤقتاً</h3>
                    <p className="font-bold text-sm opacity-90">جاري إجراء أعمال صيانة. لا يمكن إنشاء طلبات جديدة حالياً.</p>
                </div>
            )}

            {!systemConfig.isSystemPaused && (
                <>
                {resolvedShortages.length > 0 && (
                    <div className="bg-green-50 border-l-4 border-green-500 p-4 rounded-lg shadow-sm animate-fade-in mb-4">
                        <h3 className="font-bold text-green-800 flex items-center gap-2 mb-2 text-lg"><Warehouse size={24} className="text-green-600" /> تم توفير النواقص! يرجى إعادة الطلب من المخزن الرئيسي</h3>
                        <p className="text-xs text-green-700 mb-3 font-bold">قام مسئول النواقص بتوفير الأصناف التالية. اضغط "إضافة للسلة" لإنشاء طلب تحويل جديد من المخزن.</p>
                        <div className="space-y-2">
                            {resolvedShortages.map(rep => (
                                <div key={rep.id} className="bg-white p-3 rounded border border-green-200 flex justify-between items-center shadow-sm">
                                    <div><p className="font-bold text-black">{products.find(p => p.code === rep.productCode)?.name}</p><p className="text-xs text-green-700">تم الحل: {new Date(rep.resolvedAt || Date.now()).toLocaleDateString('en-GB')}</p></div>
                                    <div className="flex gap-2"><button onClick={() => addToCartFromShortage(rep.id, rep.productCode, rep.requestedQuantity)} className="bg-black text-white px-3 py-1.5 rounded text-xs font-bold hover:bg-gray-800 shadow-sm">إضافة للسلة ({rep.requestedQuantity})</button><button onClick={() => archiveShortageNotification(rep.id)} className="text-gray-400 hover:text-gray-600 px-1" title="إخفاء التنبيه"><X size={16} /></button></div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div className="bg-white p-6 rounded-lg shadow-md border-t-4 border-orange-500 relative">
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-xl font-bold text-black flex items-center gap-2"><Search className="text-orange-600" /> بحث عن صنف (بالاسم أو الكود)</h2>
                        <div className="flex items-center gap-2">
                            {myBranch?.region && (
                                <span className="bg-blue-100 text-blue-800 text-xs px-3 py-1 rounded-full font-bold border border-blue-200">
                                    نطاق البحث: {myBranch.region} + العام
                                </span>
                            )}
                            <div className="hidden sm:flex items-center gap-1.5 bg-orange-50 px-3 py-1 rounded-full border border-orange-100 animate-pulse">
                                <Sparkles size={14} className="text-orange-500" />
                                <span className="text-[10px] font-black text-orange-700 uppercase">استخدم * للحروف المفقودة</span>
                            </div>
                        </div>
                    </div>
                    
                    <div className="flex gap-2 mb-2 relative">
                        <input type="text" value={searchCode} onChange={(e) => setSearchCode(e.target.value)} placeholder="مثال: بان*ول (للبحث عن بانادول، بانتينول...)" className="flex-1 p-3 border border-orange-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none text-gray-900 bg-white placeholder-gray-400 font-bold" onKeyDown={(e) => e.key === 'Enter' && handleSearch()} />
                        <button onClick={handleSearch} className="bg-orange-600 text-white px-6 rounded-lg hover:bg-orange-700 transition font-bold shadow-lg shadow-orange-100">بحث</button>
                    </div>
                    <p className="text-[9px] text-slate-400 font-bold mr-1 mb-4 flex items-center gap-1"><HelpCircle size={10}/> يمكنك استبدال أي حرف لا تتذكره بالرمز <span className="text-orange-600 font-black text-xs">*</span></p>

                    {searchResults.length > 0 && (
                        <div className="absolute left-6 right-6 top-[135px] z-50 bg-white border-2 border-orange-200 rounded-xl shadow-2xl overflow-hidden animate-fade-in">
                            <div className="bg-orange-50 p-2 border-b border-orange-100 flex justify-between items-center">
                                <span className="text-xs font-black text-orange-800">نتائج البحث ({searchResults.length} صنف)</span>
                                <button onClick={() => setSearchResults([])} className="text-orange-600 hover:text-orange-800"><X size={18}/></button>
                            </div>
                            <div className="max-h-60 overflow-y-auto custom-scrollbar">
                                {searchResults.map(p => {
                                    return (
                                    <div 
                                        key={p.code} 
                                        onClick={() => selectProduct(p)}
                                        className={`p-3 border-b last:border-0 cursor-pointer flex justify-between items-center group transition-colors hover:bg-slate-50`}
                                    >
                                        <div className="flex items-center gap-3 flex-1">
                                            <div>
                                                <p className="font-bold text-slate-900 group-hover:text-orange-700 flex items-center gap-2">
                                                    {p.name}
                                                    {p.isFridge && <Snowflake size={14} className="text-blue-500" />}
                                                    {p.isControlled && <ShieldCheck size={14} className="text-amber-500" />}
                                                </p>
                                                <p className="text-[10px] text-slate-500 font-mono">كود: {p.code}</p>
                                            </div>
                                        </div>
                                        <ChevronLeft size={16} className="text-slate-300 group-hover:text-orange-500 transform group-hover:-translate-x-1 transition-all" />
                                    </div>
                                )})}
                            </div>
                        </div>
                    )}

                    {foundProduct && (
                    <div className={`border p-4 rounded-lg animate-fade-in ${isSearchingStock ? 'bg-white border-orange-200' : (foundProductStock > 0 ? 'bg-gray-50 border-gray-200' : 'bg-red-50 border-red-200')}`}>
                        <div className="flex flex-col gap-4">
                            <div className="flex justify-between items-start">
                                <div className="flex-1">
                                    <h3 className="font-bold text-lg text-black flex items-center gap-2">
                                    {foundProduct.name}
                                    {foundProduct.isFridge && <span className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full flex items-center gap-1"><Snowflake size={12}/> ثلاجة</span>}
                                    </h3>
                                    <p className="text-sm text-gray-700 font-mono">كود: {foundProduct.code}</p>
                                    {foundProduct.isControlled && <p className="text-xs text-amber-700 font-bold mt-1 flex items-center gap-1"><ShieldAlert size={12}/> تنبيه: هذا الصنف يحتاج موافقة مدير المنطقة قبل الصرف</p>}
                                    
                                    {isSearchingStock ? (
                                        <p className="text-xs text-orange-600 font-bold mt-1 flex items-center gap-1"><Loader2 size={12} className="animate-spin"/> جاري البحث في الشبكة...</p>
                                    ) : foundProductStock > 0 ? (
                                        <p className="text-xs text-green-600 font-bold mt-1">إجمالي المتوفر في الشبكة {myBranch?.region ? `(${myBranch.region} + العام)` : ''}: {foundProductStock} قطعة</p>
                                    ) : (
                                        <p className="text-xs text-red-600 font-bold mt-1 flex items-center gap-1"><AlertTriangle size={12}/> غير متوفر في أي فرع {myBranch?.region ? 'بنفس المنطقة أو المخازن' : ''}</p>
                                    )}
                                </div>
                                <button onClick={() => setFoundProduct(null)} className="text-slate-400 hover:text-slate-600"><X size={16}/></button>
                            </div>
                            
                            {!isSearchingStock && foundProductStock > 0 && (
                                <div className="bg-white p-4 rounded-xl border border-orange-100 shadow-inner">
                                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-4">
                                        <div className="flex-1 w-full">
                                            <label className="text-xs font-bold text-orange-600 mb-1 block">الكمية المطلوبة:</label>
                                            <div className="flex items-center border border-orange-200 rounded-lg overflow-hidden">
                                                <button onClick={() => setRequestQuantity(Math.max(1, requestQuantity - 1))} className="px-4 py-2 bg-orange-50 text-orange-600 hover:bg-orange-100 font-bold border-l border-orange-200 transition-colors">-</button>
                                                <input type="number" value={requestQuantity} onChange={(e) => setRequestQuantity(Math.max(1, parseInt(e.target.value) || 1))} className="flex-1 text-center py-2 outline-none text-black font-black bg-white text-lg" />
                                                <button onClick={() => setRequestQuantity(requestQuantity + 1)} className="px-4 py-2 bg-orange-50 text-orange-600 hover:bg-orange-100 font-bold border-r border-orange-200 transition-colors">+</button>
                                            </div>
                                        </div>
                                        <div className="bg-orange-50 px-4 py-3 rounded-xl border border-orange-100 flex-1 w-full flex items-center gap-3">
                                            <div className="bg-orange-500 p-2 rounded-lg text-white shadow-md">
                                                <Navigation2 size={20} />
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-black text-orange-800 uppercase tracking-tighter">التوزيع الذكي (الأقرب فالأقرب)</p>
                                                <p className="text-xs font-bold text-orange-600">الأولوية لفرع واحد يملك كامل الكمية، وإلا التقسيم.</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <p className="text-xs font-black text-slate-500 flex items-center gap-1 mb-2"><Store size={14}/> خطة التوريد المقترحة:</p>
                                        {fulfillmentPlan.length === 0 ? (
                                            <p className="text-xs text-red-500 font-bold p-2 bg-red-50 rounded border border-red-100">لا تتوفر الكمية المطلوبة في أي فرع حالياً.</p>
                                        ) : (
                                            fulfillmentPlan.map(p => (
                                                <div key={p.branchId} className={`flex items-center justify-between p-2 rounded-lg border animate-fade-in transition-all ${p.isFull ? 'bg-green-50 border-green-200' : 'bg-slate-50 border-slate-100'}`}>
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-8 h-8 rounded-full border flex items-center justify-center text-xs font-black shadow-sm ${p.isFull ? 'bg-green-100 text-green-700' : 'bg-white text-slate-700'}`}>{p.qty}</div>
                                                        <div>
                                                            <span className="text-sm font-black text-slate-900 block">{p.name}</span>
                                                            <span className="text-[10px] text-slate-400 font-bold flex items-center gap-0.5"><Navigation2 size={10}/> تبعد {p.distance.toFixed(1)} كم</span>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {p.isFull ? (
                                                            <span className="bg-green-600 text-white px-2 py-0.5 rounded text-[10px] font-black border border-green-700 flex items-center gap-1"><CheckCheck size={10}/> شحنة كاملة</span>
                                                        ) : (
                                                            <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[10px] font-black border border-slate-300">جزء من الطلب</span>
                                                        )}
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                        {requestQuantity > fulfillmentPlan.reduce((s,p) => s + p.qty, 0) && (
                                            <div className="p-2 bg-amber-50 rounded border border-amber-200 text-[10px] font-bold text-amber-700 flex items-center gap-1.5 animate-pulse">
                                                <AlertTriangle size={14}/> تنبيه: سيتم توفير {fulfillmentPlan.reduce((s,p) => s + p.qty, 0)} فقط من أصل {requestQuantity} لعدم توفر الباقي في الشبكة.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {!isSearchingStock && (
                                <div className="flex items-center gap-3 mt-2">
                                    {fulfillmentPlan.length > 0 ? (
                                        <button onClick={addToCart} className="w-full bg-black text-white py-4 rounded-xl hover:bg-gray-800 transition-all flex items-center gap-2 justify-center font-black shadow-xl scale-100 hover:scale-[1.02] active:scale-95"><Plus size={22} /> إضافة للخطة وإرسال للسلة</button>
                                    ) : (
                                        <button onClick={handleReportDirectShortage} className="w-full bg-red-600 text-white py-4 rounded-xl hover:bg-red-700 transition-all flex items-center gap-2 justify-center font-black text-sm shadow-xl active:scale-95"><PackageX size={22} /> إبلاغ مسئول النواقص عن عدم التوفر</button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                    )}
                </div>
                </>
            )}

            {cart.length > 0 && (
                <div className="bg-white p-6 rounded-lg shadow-md border-t-4 border-gray-600 animate-fade-in">
                    <h3 className="text-lg font-bold text-black mb-4 flex items-center gap-2"><ShoppingCart className="text-gray-800" /> سلة الطلبات ({cart.length})</h3>
                    <div className="space-y-2 mb-4 max-h-60 overflow-y-auto custom-scrollbar">
                        {cart.map((item, idx) => (
                            <div key={idx} className="flex justify-between items-center bg-gray-50 p-3 rounded border border-gray-100">
                                <div className="flex-1">
                                    <p className="font-bold text-black flex items-center gap-2">
                                        {item.product.name}
                                        {item.product.isFridge && <Snowflake size={14} className="text-blue-500" />}
                                        {item.product.isControlled && <ShieldCheck size={14} className="text-amber-500"/>}
                                    </p>
                                    <div className="flex items-center gap-3 mt-1">
                                        <span className="text-[10px] bg-white border px-2 py-0.5 rounded text-gray-500 font-bold">الكمية: {item.quantity}</span>
                                        <span className="text-[10px] bg-orange-50 border border-orange-100 px-2 py-0.5 rounded text-orange-700 font-bold flex items-center gap-1"><Store size={10}/> {item.targetBranchName}</span>
                                        {item.product.isControlled && <span className="text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded flex items-center gap-1 font-bold animate-pulse"><ShieldAlert size={10}/> يحتاج موافقة المنطقة</span>}
                                    </div>
                                </div>
                                <button onClick={() => removeFromCart(item.product.code, item.targetBranchId)} className="text-red-600 hover:text-red-800 p-1"><Trash size={18} /></button>
                            </div>
                        ))}
                    </div>
                    <button onClick={handleSendAllRequests} disabled={systemConfig.isSystemPaused} className={`w-full py-3 rounded-lg font-bold flex items-center justify-center gap-2 ${systemConfig.isSystemPaused ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-orange-600 text-white hover:shadow-lg transition'}`}><Send size={18} /> إرسال جميع الطلبات للفروع</button>
                </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white p-6 rounded-lg shadow-md border-t-4 border-orange-500 h-fit">
            <div className="flex flex-wrap justify-between items-center mb-4 gap-2"><h2 className="text-xl font-bold text-black">طلباتي الجارية (الصادرة)</h2><DateFilterControl /></div>
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
              {outgoingRequests.length === 0 ? <p className="text-gray-500 text-center py-8">{(dateFrom || dateTo) ? 'لا توجد طلبات في هذا التاريخ' : 'لا يوجد طلبات جارية حالياً'}</p> : 
                outgoingRequests.sort((a,b) => b.createdAt - a.createdAt).map(req => {
                  const prod = products.find(p => p.code === req.productCode);
                  const targetBranchName = branches.find(b => b.id === req.targetBranchId)?.name || (req.targetBranchId === 'MAIN_WAREHOUSE' ? 'المخزن الرئيسي' : 'غير معروف');
                  return (
                  <div key={req.id} className="border border-gray-200 p-3 rounded-lg bg-gray-50 animate-fade-in transition-all duration-300 hover:shadow-md">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-bold text-black flex items-center gap-2 flex-wrap">{prod?.name}{prod?.isFridge && <Snowflake size={16} className="text-blue-500" />}{prod?.isControlled && <ShieldCheck size={16} className="text-amber-500" />}<span className="bg-gray-200 text-black text-xs px-2 py-0.5 rounded-full font-bold">طلب: {req.quantity}</span></div>
                        <div className="flex items-center gap-1 text-sm text-gray-700 mt-1"><span>الفرع المورد:</span><span className="font-bold text-black">{targetBranchName}</span></div>
                        <div className="text-[10px] text-gray-400 mt-1">{new Date(req.createdAt).toLocaleDateString('en-GB')}</div>
                      </div>
                      <StatusBadge status={req.status} />
                    </div>
                    {req.status === RequestStatus.AWAITING_AREA_APPROVAL && (
                        <div className="mt-2 bg-amber-50 p-2 rounded text-[10px] font-bold text-amber-800 border border-amber-200 flex items-center gap-2">
                            <ShieldCheck size={14} className="animate-pulse" />
                            هذا الطلب خاضع لإشراف المنطقة، يرجى انتظار الموافقة.
                        </div>
                    )}
                    
                    {(req.status === RequestStatus.PENDING || req.status === RequestStatus.AWAITING_AREA_APPROVAL) && (
                        <div className="mt-2 flex justify-between items-center border-t border-gray-100 pt-2"><div className="flex items-center gap-2"><span className="text-[10px] text-gray-500 font-bold">صلاحية الطلب:</span><SimpleCountdownTimer targetDate={req.expiresAt} createdAt={req.createdAt} /></div><div className="flex gap-2"><button onClick={() => setEditQuantityModal({id: req.id, qty: req.quantity})} className="text-blue-600 hover:bg-blue-50 px-3 py-1.5 rounded text-xs font-bold border border-blue-200 flex items-center gap-1 transition shadow-sm"><Edit2 size={14}/> تعديل</button><button onClick={() => initiateCancel(req.id)} className="text-red-600 text-xs font-bold border border-red-200 px-3 py-1.5 rounded hover:bg-red-50 hover:border-red-400 flex items-center gap-1 transition shadow-sm"><Ban size={14} /> إلغاء</button></div></div>
                    )}

                    {(req.status === RequestStatus.APPROVED || req.status === RequestStatus.DELIVERED) && (
                        <div className="mt-2 text-xs bg-white border border-gray-200 p-2 rounded space-y-1">
                            <div className="flex justify-between items-center mb-1"><span className="text-gray-500 font-bold">رقم إذن الصرف:</span><span className="font-mono text-black">{req.issueNumber || '-'}</span></div>
                            <div className="flex justify-between items-center"><span className="text-gray-500 font-bold">الكمية المصروفة:</span><span className="font-bold text-green-600">{req.issuedQuantity || req.quantity}</span></div>
                            <div className="flex items-center justify-between text-slate-400 font-bold border-t border-slate-100 pt-1 mt-1">
                                <span className="flex items-center gap-1"><Lock size={10}/> تمت الموافقة - لا يمكن التعديل</span>
                            </div>
                        </div>
                    )}

                    {req.status === RequestStatus.DELIVERED && (
                        <div className="mt-3 bg-green-50 p-3 rounded border border-green-200 animate-fade-in"><h4 className="font-bold text-green-800 text-sm mb-2 flex items-center gap-1"><PackageCheck size={14}/> تأكيد استلام الطلبية</h4><div className="flex gap-2"><input type="text" placeholder="رقم استلام الإذن" className="flex-1 p-2 border rounded text-sm focus:ring-2 focus:ring-green-500 outline-none" value={receiptNumbers[req.id] || ''} onChange={(e) => setReceiptNumbers({...receiptNumbers, [req.id]: e.target.value})} /><button onClick={() => handleConfirmReception(req.id)} className="bg-green-600 text-white px-3 py-1 rounded text-sm font-bold hover:bg-green-700">تأكيد</button></div></div>
                    )}
                  </div>
                  )
                })
              }
            </div>
          </div>
        </div>
      )}

      {activeTab === 'incoming' && (
        <div className="animate-fade-in">
            <div className="bg-blue-50 p-4 rounded-lg mb-4 border border-blue-100 flex items-center gap-2">
                <Info size={20} className="text-blue-500" />
                <p className="text-sm font-bold text-blue-700">الطلبات الواردة العاجلة تظهر الآن في الشريط العلوي العائم لسهولة الوصول.</p>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-md border-t-4 border-blue-500">
                <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
                    <div>
                        <h2 className="text-xl font-bold text-black flex items-center gap-2"><ArrowDownLeft className="text-blue-600" /> سجل الطلبات الواردة (التي طلبها الآخرون مني)</h2>
                        <p className="text-xs text-slate-500 font-bold mt-1">متابعة حالة جميع الطلبات التي تم توجيهها لفرعك.</p>
                    </div>
                    <div className="flex gap-2 items-center">
                        <select
                            className="p-2 border rounded-lg text-xs font-bold bg-white text-gray-700 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
                            value={incomingStatusFilter}
                            onChange={(e) => setIncomingStatusFilter(e.target.value)}
                        >
                            <option value="ALL">كل الحالات</option>
                            <option value={RequestStatus.PENDING}>قيد الانتظار</option>
                            <option value={RequestStatus.APPROVED}>تمت الموافقة</option>
                            <option value={RequestStatus.DELIVERED}>تم الصرف - بانتظار الاستلام</option>
                            <option value={RequestStatus.COMPLETED}>مكتملة</option>
                            <option value={RequestStatus.REJECTED}>مرفوضة</option>
                            <option value={RequestStatus.EXPIRED}>منتهية (وقت)</option>
                            <option value={RequestStatus.CANCELLED}>ملغاة</option>
                        </select>
                        <DateFilterControl />
                        <button 
                            onClick={handleLoadArchive}
                            disabled={isLoadingArchive}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-slate-200"
                            title="طلب من الأرشيف (يجب تحديد تاريخ البداية)"
                        >
                            {isLoadingArchive ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                            <span className="hidden sm:inline">من الأرشيف</span>
                        </button>
                    </div>
                </div>

                <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full text-right text-sm">
                        <thead className="bg-slate-50 text-slate-600 font-bold border-b">
                            <tr>
                                <th className="p-4">التاريخ</th>
                                <th className="p-4">الفرع الطالب (من)</th>
                                <th className="p-4">الصنف</th>
                                <th className="p-4 text-center">الكمية (طلب / صرف)</th>
                                <th className="p-4 text-center">الحالة</th>
                                <th className="p-4">تفاصيل إضافية</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {allIncomingHistory.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="p-8 text-center text-slate-400 font-bold">
                                        لا يوجد سجل طلبات واردة 
                                        {!showArchiveIncoming && !dateFrom && !dateTo && " (آخر 48 ساعة)"}
                                    </td>
                                </tr>
                            ) : (
                                allIncomingHistory.map(req => {
                                    const prod = products.find(p => p.code === req.productCode);
                                    const requesterName = branches.find(b => b.id === req.requesterBranchId)?.name || 'غير معروف';
                                    const driverName = req.driverId ? users.find(u => u.id === req.driverId)?.name : null;
                                    
                                    return (
                                        <tr key={req.id} className="hover:bg-slate-50 transition-colors">
                                            <td className="p-4">
                                                <div className="flex flex-col">
                                                    <span className="font-bold text-slate-900 text-xs">{new Date(req.createdAt).toLocaleDateString('en-GB')}</span>
                                                    <span className="font-mono text-[10px] text-slate-400">{new Date(req.createdAt).toLocaleTimeString('en-GB')}</span>
                                                </div>
                                            </td>
                                            <td className="p-4 font-black text-slate-800">{requesterName}</td>
                                            <td className="p-4">
                                                <span className="font-bold text-slate-900 block">{prod?.name || req.productCode}</span>
                                                <span className="text-[10px] text-slate-400 font-mono">{prod?.code}</span>
                                            </td>
                                            <td className="p-4 text-center">
                                                <div className="flex flex-col items-center">
                                                    <span className="text-xs font-bold text-slate-500">طلب: {req.quantity}</span>
                                                    {req.issuedQuantity !== undefined && (
                                                        <span className="text-xs font-black text-green-600">صرف: {req.issuedQuantity}</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="p-4 text-center">
                                                <StatusBadge status={req.status} />
                                            </td>
                                            <td className="p-4 text-xs">
                                                {req.status === RequestStatus.REJECTED && (
                                                    <span className="text-red-500 font-bold block">رفض: {req.rejectionReason || '-'}</span>
                                                )}
                                                {req.issueNumber && (
                                                    <span className="text-slate-500 font-mono block">إذن: {req.issueNumber}</span>
                                                )}
                                                {req.receiptNumber && (
                                                    <span className="text-green-600 font-mono block font-bold mt-1">استلام: {req.receiptNumber}</span>
                                                )}
                                                {req.driverId && (
                                                    <div className="mt-1">
                                                        <span className="text-blue-600 font-bold flex items-center gap-1"><Truck size={10}/> تم تعيين مندوب</span>
                                                        {driverName && <span className="text-[10px] text-slate-500 font-bold block mr-3">{driverName}</span>}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="bg-white p-6 rounded-lg shadow-md border-t-4 border-gray-500 animate-fade-in">
             {/* ... (Existing History Content) ... */}
             <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
                <h2 className="text-xl font-bold text-black flex items-center gap-2"><History className="text-gray-600" /> سجل الطلبات السابقة (الأرشيف)</h2>
                <div className="flex gap-2 items-center">
                    <select 
                        className="p-2 border rounded-lg text-xs font-bold bg-white text-gray-700 outline-none focus:ring-2 focus:ring-orange-500 shadow-sm"
                        value={historyStatusFilter}
                        onChange={(e) => setHistoryStatusFilter(e.target.value)}
                    >
                        <option value="ALL">كل الحالات</option>
                        <option value={RequestStatus.COMPLETED}>مكتملة</option>
                        <option value={RequestStatus.REJECTED}>مرفوضة</option>
                        <option value={RequestStatus.EXPIRED}>منتهية (وقت)</option>
                        <option value={RequestStatus.CANCELLED}>ملغاة</option>
                    </select>
                    <DateFilterControl />
                    <button 
                        onClick={handleLoadArchive}
                        disabled={isLoadingArchive}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-slate-200"
                        title="طلب من الأرشيف (يجب تحديد تاريخ البداية)"
                    >
                        {isLoadingArchive ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                        <span className="hidden sm:inline">من الأرشيف</span>
                    </button>
                </div>
             </div>
             
             <div className="overflow-x-auto">
                 <table className="w-full text-right text-sm">
                     <thead className="bg-slate-50 text-slate-600 font-bold border-b">
                         <tr>
                             <th className="p-4">التاريخ</th>
                             <th className="p-4">الصنف</th>
                             <th className="p-4">النوع</th>
                             <th className="p-4">الطرف الآخر</th>
                             <th className="p-4">الكمية</th>
                             <th className="p-4">الحالة</th>
                             <th className="p-4">تفاصيل إضافية</th>
                         </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-100">
                         {historyRequests.length === 0 ? <tr><td colSpan={7} className="p-8 text-center text-slate-400 font-bold">لا يوجد سجل تاريخي مطابق {!showArchiveHistory && !dateFrom && !dateTo && " (آخر 48 ساعة)"}</td></tr> : 
                             historyRequests.sort((a,b) => b.createdAt - a.createdAt).map(req => {
                                 const isIncoming = req.targetBranchId === currentUser.branchId;
                                 const otherParty = isIncoming ? branches.find(b => b.id === req.requesterBranchId)?.name : branches.find(b => b.id === req.targetBranchId)?.name;
                                 return (
                                     <tr key={req.id} className="hover:bg-slate-50">
                                         <td className="p-4">
                                            <div className="flex flex-col">
                                                <span className="font-bold text-slate-900 text-xs">{new Date(req.createdAt).toLocaleDateString('en-GB')}</span>
                                                <span className="font-mono text-[10px] text-slate-400">{new Date(req.createdAt).toLocaleTimeString('en-GB')}</span>
                                            </div>
                                         </td>
                                         <td className="p-4 font-bold text-slate-900">{products.find(p => p.code === req.productCode)?.name}</td>
                                         <td className="p-4">
                                             <span className={`px-2 py-1 rounded text-[10px] font-black ${isIncoming ? 'bg-blue-50 text-blue-600' : 'bg-orange-50 text-orange-600'}`}>
                                                 {isIncoming ? 'وارد' : 'صادر'}
                                             </span>
                                         </td>
                                         <td className="p-4 text-slate-600 font-bold">{otherParty}</td>
                                         <td className="p-4 font-mono text-slate-600 font-bold">{req.issuedQuantity || req.quantity}</td>
                                         <td className="p-4"><StatusBadge status={req.status} /></td>
                                         <td className="p-4 text-xs">
                                             {req.rejectionReason && (
                                                 <div className="text-red-500 font-bold mt-1">سبب الرفض: {req.rejectionReason}</div>
                                             )}
                                             {req.issueNumber && (
                                                 <div className="text-blue-600 font-mono font-bold mt-1">صرف: {req.issueNumber}</div>
                                             )}
                                             {req.receiptNumber && (
                                                 <div className="text-green-600 font-mono font-bold mt-1">استلام: {req.receiptNumber}</div>
                                             )}
                                         </td>
                                     </tr>
                                 )
                             })
                         }
                     </tbody>
                 </table>
             </div>
        </div>
      )}

      {/* ... (Modals remain unchanged) ... */}
      {rejectionModal && (
          <div className="fixed inset-0 bg-black/60 z-[100] flex items-start justify-center p-4 pt-20 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-red-500">
                <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center text-red-600 mx-auto mb-4"><X size={32}/></div>
                    <h3 className="text-xl font-bold text-black mb-1">رفض الطلب</h3>
                    <p className="text-sm text-slate-500">{rejectionModal.product}</p>
                </div>
                
                <div className="mb-6">
                    <label className="text-xs font-bold text-slate-500 block mb-1">سبب الرفض</label>
                    <select className="w-full p-2 border rounded font-bold text-sm mb-2" onChange={(e) => setRejectionReason(e.target.value)} value={rejectionReason}>
                        <option value="">-- اختر السبب --</option>
                        <option value="الكمية غير متوفرة">الكمية غير متوفرة</option>
                        <option value="رصيد محجوز">رصيد محجوز</option>
                        <option value="أخرى">أخرى</option>
                    </select>
                    {rejectionReason === 'أخرى' && <input type="text" className="w-full p-2 border rounded text-sm" placeholder="اكتب السبب..." onChange={(e) => setRejectionReason(e.target.value)} />}
                </div>

                <div className="flex gap-3">
                    <button onClick={handleRejection} disabled={!rejectionReason} className="flex-1 bg-red-600 text-white py-3 rounded-lg font-bold hover:bg-red-700 disabled:opacity-50">تأكيد الرفض</button>
                    <button onClick={() => setRejectionModal(null)} className="flex-1 bg-gray-100 text-black py-3 rounded-lg font-bold hover:bg-gray-200">إلغاء</button>
                </div>
            </div>
          </div>
      )}

      {/* Cancel Request Confirmation Modal */}
      {requestToCancel && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-red-500">
                <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center text-red-600 mx-auto mb-4">
                        <Ban size={32} />
                    </div>
                    <h3 className="text-xl font-bold text-black mb-2">إلغاء الطلب</h3>
                    <p className="text-gray-600 text-sm font-bold">هل أنت متأكد من رغبتك في إلغاء هذا الطلب نهائياً؟ لا يمكن التراجع عن هذا الإجراء.</p>
                </div>
                <div className="flex gap-3">
                    <button onClick={confirmCancelAction} className="flex-1 bg-red-600 text-white py-3 rounded-lg font-bold hover:bg-red-700 shadow-md">نعم، إلغاء</button>
                    <button onClick={() => setRequestToCancel(null)} className="flex-1 bg-gray-100 text-black py-3 rounded-lg font-bold hover:bg-gray-200">تراجع</button>
                </div>
            </div>
        </div>
      )}

      {/* Edit Quantity Modal */}
      {editQuantityModal && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-blue-500">
                <h3 className="text-lg font-bold mb-4 text-center">تعديل الكمية المطلوبة</h3>
                <input type="number" min="1" className="w-full p-3 border rounded-xl text-center text-2xl font-bold mb-6" value={editQuantityModal.qty} onChange={(e) => setEditQuantityModal({...editQuantityModal, qty: parseInt(e.target.value) || 1})} />
                <div className="flex gap-3">
                    <button onClick={() => { updateRequestQuantity(editQuantityModal.id, editQuantityModal.qty); setEditQuantityModal(null); }} className="flex-1 bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700">حفظ</button>
                    <button onClick={() => setEditQuantityModal(null)} className="flex-1 bg-gray-100 text-black py-3 rounded-lg font-bold hover:bg-gray-200">إلغاء</button>
                </div>
            </div>
        </div>
      )}

      {deleteConfirmModal && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-gray-500">
                <div className="text-center mb-6">
                    <Trash size={40} className="mx-auto text-gray-400 mb-4" />
                    <h3 className="text-lg font-bold text-black">حذف السجل</h3>
                    <p className="text-gray-500 text-sm mt-2">هل أنت متأكد من حذف هذا السجل من الأرشيف؟</p>
                </div>
                <div className="flex gap-3">
                    <button onClick={confirmDeleteHistory} className="flex-1 bg-red-600 text-white py-2 rounded font-bold hover:bg-red-700">حذف</button>
                    <button onClick={() => setDeleteConfirmModal(null)} className="flex-1 bg-gray-100 text-black py-2 rounded font-bold hover:bg-gray-200">إلغاء</button>
                </div>
            </div>
        </div>
      )}

      {/* Shortage Report Modal */}
      {isShortageModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-red-500">
                <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center text-red-600 mx-auto mb-4"><PackageX size={32}/></div>
                    <h3 className="text-xl font-bold text-black mb-1">إبلاغ عن نواقص</h3>
                    <p className="text-sm text-slate-500">{foundProduct?.name}</p>
                </div>
                <div className="mb-6">
                    <label className="text-xs font-bold text-slate-500 block mb-1">الكمية المطلوبة</label>
                    <input type="number" min="1" className="w-full p-3 border rounded-xl text-center text-2xl font-bold" value={shortageQty} onChange={(e) => setShortageQty(parseInt(e.target.value) || 1)} />
                </div>
                <div className="flex gap-3">
                    <button onClick={confirmShortageReport} className="flex-1 bg-red-600 text-white py-3 rounded-lg font-bold hover:bg-red-700 shadow-lg">إرسال البلاغ</button>
                    <button onClick={() => setIsShortageModalOpen(false)} className="flex-1 bg-gray-100 text-black py-3 rounded-lg font-bold hover:bg-gray-200">إلغاء</button>
                </div>
            </div>
        </div>
      )}

    </div>
  );
};

export default BranchView;

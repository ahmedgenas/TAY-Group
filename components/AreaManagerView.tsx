
import React, { useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { RequestStatus, TransferRequest, Product, Branch } from '../types';
import { 
  BarChart3, Activity, Clock, Truck, TrendingUp, Filter, Download, 
  MapPin, AlertTriangle, CheckCircle, PackageSearch, Search, 
  Timer, Calendar, RefreshCw, Layers, Gauge, Box, ArrowRightLeft, ShieldCheck, Check, X,
  AlertOctagon, FileText, FileClock
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend, CartesianGrid } from 'recharts';
import * as XLSX from 'xlsx';

const AreaManagerView: React.FC = () => {
  const { currentUser, requests, branches, products, approveAreaRequest, rejectRequest, addNotification, users } = useStore();
  const [activeTab, setActiveTab] = useState<'kpi' | 'exchanges' | 'delivery' | 'approvals' | 'reports'>('kpi');
  const [showExpiredReport, setShowExpiredReport] = useState(false);
  
  // Date Filtering
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Calculate effective managed branch IDs combining individual assignments and regions
  const managedBranchIds = useMemo(() => {
      if (!currentUser) return [];
      let ids = new Set(currentUser.managedBranchIds || []);
      
      if (currentUser.managedRegions && currentUser.managedRegions.length > 0) {
          branches
            .filter(b => b.region && currentUser.managedRegions?.includes(b.region))
            .forEach(b => ids.add(b.id));
      }
      
      return Array.from(ids);
  }, [currentUser, branches]);

  if (!currentUser || managedBranchIds.length === 0) return null;

  // Filter requests involving managed branches
  const managedRequests = useMemo(() => {
    return requests.filter(r => {
        const involvesManaged =  managedBranchIds.includes(r.requesterBranchId) || managedBranchIds.includes(r.targetBranchId);
        if (!involvesManaged) return false;
        
        if (dateFrom || dateTo) {
            const date = new Date(r.createdAt);
            const start = dateFrom ? new Date(dateFrom) : null;
            const end = dateTo ? new Date(dateTo) : null;
            if (start) start.setHours(0,0,0,0);
            if (end) end.setHours(23,59,59,999);
            if (start && date < start) return false;
            if (end && date > end) return false;
        }
        return true;
    });
  }, [requests, managedBranchIds, dateFrom, dateTo]);

  // Special Approvals Logic
  const specialApprovalRequests = useMemo(() => {
      return requests.filter(r => 
          r.status === RequestStatus.AWAITING_AREA_APPROVAL && 
          (managedBranchIds.includes(r.targetBranchId))
      );
  }, [requests, managedBranchIds]);

  // Statistics Calculation
  const stats = useMemo(() => {
    const total = managedRequests.length;
    const completed = managedRequests.filter(r => r.status === RequestStatus.COMPLETED).length;
    const expired = managedRequests.filter(r => r.status === RequestStatus.EXPIRED).length;
    const pending = managedRequests.filter(r => r.status === RequestStatus.PENDING || r.status === RequestStatus.APPROVED).length;
    
    // Performance: Average Response Time (in minutes)
    let avgResponseTime = 0;
    const responseTimes = managedRequests
        .filter(r => r.respondedAt && r.respondedAt > r.createdAt)
        .map(r => (r.respondedAt! - r.createdAt) / 60000)
        .filter(time => time > 0 && time < 100000); // Filter out negative times and unrealistically large times (e.g., > 69 days)
        
    if (responseTimes.length > 0) {
        if (responseTimes.length > 3) {
            const sorted = [...responseTimes].sort((a, b) => a - b);
            const q1 = sorted[Math.floor(sorted.length * 0.25)];
            const q3 = sorted[Math.floor(sorted.length * 0.75)];
            const iqr = q3 - q1;
            const lowerBound = Math.max(0, q1 - 1.5 * iqr); // Ensure lower bound is not negative
            const upperBound = q3 + 1.5 * iqr;
            
            const filtered = sorted.filter(x => x >= lowerBound && x <= upperBound);
            const finalTimes = filtered.length > 0 ? filtered : sorted;
            avgResponseTime = Math.round(finalTimes.reduce((a,b) => a+b, 0) / finalTimes.length);
        } else {
            avgResponseTime = Math.round(responseTimes.reduce((a,b) => a+b, 0) / responseTimes.length);
        }
    }

    return { total, completed, expired, pending, avgResponseTime };
  }, [managedRequests]);

  // Expired Report Analysis
  const expiredAnalysis = useMemo(() => {
      const expiredReqs = managedRequests.filter(r => r.status === RequestStatus.EXPIRED);
      const branchCounts: Record<string, {name: string, count: number, reqs: TransferRequest[]}> = {};
      
      expiredReqs.forEach(req => {
          const bId = req.targetBranchId; // The branch that failed to respond (Supplier)
          if (!branchCounts[bId]) {
              branchCounts[bId] = {
                  name: branches.find(b => b.id === bId)?.name || 'Unknown',
                  count: 0,
                  reqs: []
              };
          }
          branchCounts[bId].count++;
          branchCounts[bId].reqs.push(req);
      });

      return Object.values(branchCounts).sort((a,b) => b.count - a.count);
  }, [managedRequests, branches]);

  // Chart Data: Branch Performance
  const branchChartData = useMemo(() => {
    return managedBranchIds.map(bId => {
        const branch = branches.find(b => b.id === bId);
        const branchRequests = managedRequests.filter(r => r.targetBranchId === bId);
        const responded = branchRequests.filter(r => r.respondedAt).length;
        const expiredCount = branchRequests.filter(r => r.status === RequestStatus.EXPIRED).length;
        
        return {
            name: branch?.name || 'Unknown',
            'إجمالي الوارد': branchRequests.length,
            'المنتهي وقتها': expiredCount,
            'تم الرد': responded
        };
    });
  }, [managedRequests, managedBranchIds, branches]);

  // Table Data: Product Exchange Popularity
  const topExchangedProducts = useMemo(() => {
      const counts: Record<string, number> = {};
      managedRequests.forEach(r => {
          counts[r.productCode] = (counts[r.productCode] || 0) + (r.issuedQuantity || r.quantity);
      });
      return Object.entries(counts)
        .map(([code, qty]) => ({
            code,
            qty,
            name: products.find(p => p.code === code)?.name || code
        }))
        .sort((a,b) => b.qty - a.qty)
        .slice(0, 8);
  }, [managedRequests, products]);

  // --- Operations Log Data ---
  const operationsLogData = useMemo(() => {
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

      const formatTime = (ts: any) => {
          const d = parseReportDate(ts);
          if (!d) return '-';
          try {
              return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true });
          } catch (e) { return '-'; }
      };

      const formatDate = (ts: any) => {
          const d = parseReportDate(ts);
          if (!d) return '-';
          try {
              return d.toLocaleDateString('en-GB');
          } catch (e) { return '-'; }
      };

      return managedRequests
          .sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0))
          .map(req => {
              const product = products.find(p => p.code === req.productCode);
              const source = branches.find(b => b.id === req.targetBranchId);
              const target = branches.find(b => b.id === req.requesterBranchId);
              const driver = users.find(u => u.id === req.driverId);

              return {
                  id: req.id,
                  date: formatDate(req.createdAt),
                  reqTime: formatTime(req.createdAt),
                  acceptTime: formatTime(req.respondedAt),
                  pickupTime: formatTime(req.pickedUpAt),
                  deliveryTime: formatTime(req.deliveredAt),
                  confirmTime: req.status === RequestStatus.COMPLETED ? formatTime(req.completedAt || req.updatedAt) : '-', 
                  sourceName: source?.name || req.targetBranchId,
                  targetName: target?.name || req.requesterBranchId,
                  productName: product?.name || req.productCode,
                  qty: req.quantity,
                  status: req.status,
                  rejectionReason: req.rejectionReason || '-',
                  driverName: driver?.name || (req.driverId ? 'مستخدم محذوف' : '-'),
                  issueNumber: req.issueNumber || '-',
                  receiptNumber: req.receiptNumber || '-'
              };
          });
  }, [managedRequests, products, branches, users]);

  const handleOperationsExport = () => {
      if (operationsLogData.length === 0) {
          addNotification("لا توجد بيانات لتصديرها", "warning");
          return;
      }
      
      const data = operationsLogData.map(r => ({
          'التاريخ': r.date,
          'وقت الطلب': r.reqTime,
          'الصنف': r.productName,
          'من (المورد)': r.sourceName,
          'إلى (الطالب)': r.targetName,
          'الكمية': r.qty,
          'الحالة': r.status,
          'سبب الرفض': r.rejectionReason,
          'رقم الإذن': r.issueNumber,
          'رقم الاستلام': r.receiptNumber,
          'وقت الرد': r.acceptTime,
          'وقت التأكيد': r.confirmTime,
      }));

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "سجل العمليات");
      XLSX.writeFile(wb, `Area_Operations_Log_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExport = () => {
      if (managedRequests.length === 0) {
          addNotification("لا توجد بيانات لتصديرها", "warning");
          return;
      }
      
      addNotification("جاري تنزيل ملف الإكسل...", "success");

      const data = managedRequests.map(req => {
          const product = products.find(p => p.code === req.productCode);
          const source = branches.find(b => b.id === req.targetBranchId);
          const target = branches.find(b => b.id === req.requesterBranchId);
          
          return {
              "التاريخ": new Date(req.createdAt).toLocaleDateString('ar-EG'),
              "الوقت": new Date(req.createdAt).toLocaleTimeString('ar-EG'),
              "رقم الطلب": req.id.slice(-6),
              "الصنف": product?.name || req.productCode,
              "الكمية": req.issuedQuantity || req.quantity,
              "الفرع المورد (From)": source?.name || req.targetBranchId,
              "الفرع الطالب (To)": target?.name || req.requesterBranchId,
              "الحالة": req.status,
              "رقم الإذن": req.issueNumber || '-',
              "سبب الرفض": req.rejectionReason || '-'
          };
      });

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "تقرير المنطقة");
      XLSX.writeFile(wb, `Area_Manager_Report_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Area Header */}
      <div className="bg-gradient-to-r from-teal-800 to-indigo-900 text-white p-8 rounded-3xl shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/2"></div>
          <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                  <h2 className="text-3xl font-black mb-2 flex items-center gap-3"><Gauge className="text-teal-400" /> لوحة قيادة المنطقة (KPIs)</h2>
                  <p className="text-teal-100/70 font-bold text-sm">
                      الإشراف على عدد <span className="text-white underline">{managedBranchIds.length} فروع</span> • متابعة فورية لمعدلات التبادل
                  </p>
              </div>
              <div className="flex gap-3 bg-black/20 p-2 rounded-2xl backdrop-blur-md">
                  <div className="flex flex-col">
                      <label className="text-[9px] font-black uppercase text-teal-300 mb-1 px-1">تصفية التاريخ</label>
                      <div className="flex gap-2">
                          <input type="date" className="bg-white/10 border border-white/20 p-2 rounded-xl text-xs font-bold outline-none" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
                          <input type="date" className="bg-white/10 border border-white/20 p-2 rounded-xl text-xs font-bold outline-none" value={dateTo} onChange={e => setDateTo(e.target.value)} />
                      </div>
                  </div>
                  <button onClick={handleExport} className="self-end bg-teal-500 hover:bg-teal-400 text-white p-2.5 rounded-xl transition-all shadow-lg shadow-teal-900/40" title="تصدير للإكسل"><Download size={18}/></button>
              </div>
          </div>
      </div>

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <StatBox title="إجمالي طلبات المنطقة" value={stats.total} icon={<Activity className="text-blue-500"/>} color="border-blue-200" />
          <StatBox title="تبادلات مكتملة" value={stats.completed} icon={<CheckCircle className="text-green-500"/>} color="border-green-200" />
          <StatBox 
            title="فشل بسبب الوقت" 
            value={stats.expired} 
            icon={<AlertTriangle className="text-red-500"/>} 
            color="border-red-200" 
            isAlert={stats.expired > 0} 
            onClick={() => setShowExpiredReport(true)}
            className="cursor-pointer hover:bg-red-50 transition-colors"
          />
          <StatBox title="متوسط سرعة الرد" value={`${stats.avgResponseTime} دقيقة`} icon={<Timer className="text-orange-500"/>} color="border-orange-200" />
      </div>

      {/* Tabs */}
      <div className="flex bg-white p-1 rounded-2xl shadow-sm border border-slate-200 w-fit overflow-x-auto">
          <TabBtn active={activeTab === 'kpi'} onClick={() => setActiveTab('kpi')} label="مؤشرات الأداء" icon={<BarChart3 size={16}/>} />
          <TabBtn active={activeTab === 'approvals'} onClick={() => setActiveTab('approvals')} label={`اعتمادات خاصة (${specialApprovalRequests.length})`} icon={<ShieldCheck size={16}/>} isAlert={specialApprovalRequests.length > 0} />
          <TabBtn active={activeTab === 'exchanges'} onClick={() => setActiveTab('exchanges')} label="تحليل التبادلات" icon={<ArrowRightLeft size={16}/>} />
          <TabBtn active={activeTab === 'reports'} onClick={() => setActiveTab('reports')} label="سجل العمليات" icon={<FileText size={16}/>} />
      </div>

      {/* Content Areas */}
      {activeTab === 'kpi' && (
          <div className="grid lg:grid-cols-3 gap-6 animate-fade-in">
              <div className="lg:col-span-2 bg-white p-6 rounded-3xl border shadow-sm">
                  <h3 className="font-black text-lg text-slate-800 mb-6 flex items-center gap-2"><TrendingUp size={20} className="text-teal-600"/> أداء الفروع في الاستجابة</h3>
                  <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={branchChartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 'bold' }} />
                              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
                              <Tooltip contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }} />
                              <Legend verticalAlign="top" align="right" wrapperStyle={{ paddingBottom: '20px' }} />
                              <Bar dataKey="إجمالي الوارد" fill="#94a3b8" radius={[4, 4, 0, 0]} barSize={20} />
                              <Bar dataKey="تم الرد" fill="#0d9488" radius={[4, 4, 0, 0]} barSize={20} />
                              <Bar dataKey="المنتهي وقتها" fill="#e11d48" radius={[4, 4, 0, 0]} barSize={20} />
                          </BarChart>
                      </ResponsiveContainer>
                  </div>
              </div>
              <div className="bg-white p-6 rounded-3xl border shadow-sm flex flex-col">
                  <h3 className="font-black text-lg text-slate-800 mb-4">أكثر الأصناف تداولاً</h3>
                  <div className="space-y-4 flex-1">
                      {topExchangedProducts.map((p, i) => (
                          <div key={p.code} className="flex items-center justify-between group">
                              <div className="flex items-center gap-3">
                                  <span className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] font-black text-slate-400">{i+1}</span>
                                  <div>
                                      <p className="text-xs font-black text-slate-700 leading-none mb-1">{p.name}</p>
                                      <p className="text-[9px] text-slate-400 font-mono">CODE: {p.code}</p>
                                  </div>
                              </div>
                              <span className="bg-teal-50 text-teal-700 px-2 py-1 rounded-lg text-[10px] font-black border border-teal-100">x{p.qty}</span>
                          </div>
                      ))}
                  </div>
              </div>
          </div>
      )}

      {activeTab === 'approvals' && (
          <div className="grid grid-cols-1 gap-6 animate-fade-in">
              <div className="bg-amber-50 border-r-4 border-amber-500 p-6 rounded-lg shadow-sm">
                  <h2 className="text-2xl font-bold text-amber-900 flex items-center gap-2">
                      <ShieldCheck size={28} />
                      إدارة الأصناف الخاضعة للإشراف
                  </h2>
                  <p className="text-amber-800 mt-2 text-sm font-bold">
                      الطلبات التالية تحتوي على أصناف تم تصنيفها كـ "خاضعة للرقابة". لن تظهر هذه الطلبات للفروع الموردة إلا بعد موافقتك.
                  </p>
              </div>

              <div className="bg-white rounded-3xl border shadow-sm overflow-hidden">
                  <div className="p-6 border-b flex justify-between items-center bg-slate-50/50">
                      <h3 className="font-black text-lg text-slate-800">طلبات بانتظار الاعتماد</h3>
                      <span className="bg-amber-100 text-amber-800 text-xs px-3 py-1 rounded-full font-black border border-amber-200">{specialApprovalRequests.length} طلب معلق</span>
                  </div>
                  <div className="overflow-x-auto">
                      <table className="w-full text-right text-sm">
                          <thead className="bg-slate-50 text-slate-600 font-black border-b uppercase tracking-tighter text-[11px]">
                              <tr>
                                  <th className="p-4">التاريخ</th>
                                  <th className="p-4">الصنف</th>
                                  <th className="p-4">الفرع الطالب</th>
                                  <th className="p-4">الفرع المورد (المقترح)</th>
                                  <th className="p-4">الكمية</th>
                                  <th className="p-4 text-center">الإجراء</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                              {specialApprovalRequests.length === 0 ? (
                                  <tr><td colSpan={6} className="p-12 text-center text-slate-400 font-bold italic">لا توجد طلبات معلقة حالياً</td></tr>
                              ) : specialApprovalRequests.sort((a,b) => b.createdAt - a.createdAt).map(req => (
                                  <tr key={req.id} className="hover:bg-amber-50/30 transition-colors">
                                      <td className="p-4 font-mono text-[11px] text-slate-400">{new Date(req.createdAt).toLocaleDateString('ar-EG')}</td>
                                      <td className="p-4 font-black text-slate-900">{products.find(p => p.code === req.productCode)?.name || req.productCode}</td>
                                      <td className="p-4 text-slate-600 font-bold">{branches.find(b => b.id === req.requesterBranchId)?.name}</td>
                                      <td className="p-4 text-slate-600 font-bold">{branches.find(b => b.id === req.targetBranchId)?.name}</td>
                                      <td className="p-4 font-black text-amber-700">{req.quantity}</td>
                                      <td className="p-4 text-center">
                                          <div className="flex justify-center gap-2">
                                              <button onClick={() => approveAreaRequest(req.id)} className="bg-green-600 text-white px-4 py-1.5 rounded-lg text-xs font-bold hover:bg-green-700 transition shadow-sm flex items-center gap-1"><Check size={14}/> اعتماد</button>
                                              <button onClick={() => rejectRequest(req.id, "رفض مدير المنطقة")} className="bg-red-50 text-red-600 border border-red-200 px-4 py-1.5 rounded-lg text-xs font-bold hover:bg-red-100 transition flex items-center gap-1"><X size={14}/> رفض</button>
                                          </div>
                                      </td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          </div>
      )}

      {activeTab === 'exchanges' && (
          <div className="bg-white rounded-3xl border shadow-sm overflow-hidden animate-fade-in">
              <div className="p-6 border-b flex justify-between items-center bg-slate-50/50">
                  <h3 className="font-black text-lg text-slate-800">سجل التبادلات المفلتر للمنطقة</h3>
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{managedRequests.length} عملية</span>
              </div>
              <div className="overflow-x-auto">
                  <table className="w-full text-right text-sm">
                      <thead className="bg-slate-50 text-slate-500 font-black border-b uppercase tracking-tighter text-[11px]">
                          <tr>
                              <th className="p-4">التاريخ</th>
                              <th className="p-4">الصنف</th>
                              <th className="p-4">من (المورد)</th>
                              <th className="p-4">إلى (الطالب)</th>
                              <th className="p-4">الكمية</th>
                              <th className="p-4">الحالة</th>
                          </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                          {managedRequests.sort((a,b) => b.createdAt - a.createdAt).map(req => (
                              <tr key={req.id} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-4 font-mono text-[11px] text-slate-400">{new Date(req.createdAt).toLocaleDateString('ar-EG')}</td>
                                  <td className="p-4 font-black text-slate-900">{products.find(p => p.code === req.productCode)?.name || req.productCode}</td>
                                  <td className="p-4 text-slate-600 font-bold">{branches.find(b => b.id === req.targetBranchId)?.name}</td>
                                  <td className="p-4 text-slate-600 font-bold">{branches.find(b => b.id === req.requesterBranchId)?.name}</td>
                                  <td className="p-4 font-black text-teal-700">{req.issuedQuantity || req.quantity}</td>
                                  <td className="p-4">
                                      <StatusBadge status={req.status} />
                                  </td>
                              </tr>
                          ))}
                      </tbody>
                  </table>
              </div>
          </div>
      )}

      {activeTab === 'reports' && (
          <div className="space-y-4 animate-fade-in">
              <div className="bg-white p-6 rounded-3xl border shadow-sm flex justify-between items-center">
                  <div>
                      <h3 className="text-lg font-black text-slate-900 flex items-center gap-2"><FileClock size={20} className="text-blue-600"/> سجل العمليات التفصيلي للمنطقة</h3>
                      <p className="text-slate-500 text-xs font-bold mt-1">تقرير شامل بجميع التبادلات، التوقيتات، وحالات الرفض للفروع الخاضعة لإشرافك.</p>
                  </div>
                  <button onClick={handleOperationsExport} className="bg-blue-600 text-white px-6 py-3 rounded-xl font-black text-xs flex items-center gap-2 hover:bg-blue-700 transition shadow-lg">
                      <Download size={16}/> تصدير السجل (Excel)
                  </button>
              </div>
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto max-h-[600px] custom-scrollbar">
                      <table className="w-full text-right text-sm min-w-[1500px]">
                          <thead className="bg-slate-50 text-slate-600 font-bold border-b sticky top-0 z-10">
                              <tr>
                                  <th className="p-4">تاريخ الطلب</th>
                                  <th className="p-4">وقت الطلب</th>
                                  <th className="p-4">وقت رد المورد</th>
                                  <th className="p-4">وقت تأكيد الطالب</th>
                                  <th className="p-4">رقم الإذن</th>
                                  <th className="p-4">إيصال الاستلام</th>
                                  <th className="p-4">الصنف</th>
                                  <th className="p-4">الكمية</th>
                                  <th className="p-4">الحالة</th>
                                  <th className="p-4">سبب الرفض</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                              {operationsLogData.length === 0 ? (
                                  <tr><td colSpan={10} className="p-8 text-center text-slate-400 font-bold">لا توجد عمليات مسجلة في هذا النطاق الزمني</td></tr>
                              ) : operationsLogData.map((op, idx) => (
                                  <tr key={op.id} className="hover:bg-slate-50 text-black">
                                      <td className="p-4 font-mono text-xs text-slate-900 font-bold">{op.date}</td>
                                      <td className="p-4 text-xs font-mono">{op.reqTime}</td>
                                      <td className="p-4 text-xs font-mono">{op.acceptTime}</td>
                                      <td className="p-4 text-xs font-mono font-bold text-green-600">{op.confirmTime}</td>
                                      <td className="p-4 text-xs font-mono">{op.issueNumber}</td>
                                      <td className="p-4 text-xs font-bold text-slate-800">{op.receiptNumber}</td>
                                      <td className="p-4 font-bold text-slate-900">{op.productName}</td>
                                      <td className="p-4 font-bold">{op.qty}</td>
                                      <td className="p-4"><span className={`px-2 py-1 rounded text-[10px] font-black ${op.status === RequestStatus.COMPLETED ? 'bg-green-100 text-green-700' : (op.status === RequestStatus.REJECTED ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700')}`}>{op.status}</span></td>
                                      <td className="p-4 text-xs text-red-500 font-bold">{op.rejectionReason}</td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          </div>
      )}

      {/* EXPIRED REPORT MODAL */}
      {showExpiredReport && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-2xl w-full border-t-8 border-red-500 max-h-[80vh] overflow-hidden flex flex-col">
                <div className="flex justify-between items-center mb-6 shrink-0">
                    <div>
                        <h3 className="text-2xl font-black text-slate-900 flex items-center gap-2">
                            <AlertOctagon className="text-red-500" />
                            تقرير عدم الاستجابة (Expired)
                        </h3>
                        <p className="text-slate-500 text-sm font-bold mt-1">الفروع التي فشلت في الرد على الطلبات خلال المهلة المحددة (30 دقيقة)</p>
                    </div>
                    <button onClick={() => setShowExpiredReport(false)} className="bg-slate-100 p-2 rounded-full hover:bg-slate-200 text-slate-600 transition"><X size={20} /></button>
                </div>
                
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-4 p-2">
                    {expiredAnalysis.length === 0 ? (
                        <div className="text-center py-10 text-slate-400 font-bold bg-slate-50 rounded-2xl border border-slate-100">
                            <CheckCircle size={48} className="mx-auto mb-2 text-green-400" />
                            سجل نظيف! لا توجد طلبات منتهية الصلاحية.
                        </div>
                    ) : (
                        expiredAnalysis.map((item, idx) => (
                            <div key={idx} className="bg-red-50/50 border border-red-100 rounded-2xl p-4 transition-all hover:bg-red-50 hover:shadow-md">
                                <div className="flex justify-between items-center mb-3">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center text-red-600 font-black text-lg border border-red-200">{idx + 1}</div>
                                        <div>
                                            <h4 className="font-black text-lg text-slate-800">{item.name}</h4>
                                            <p className="text-[10px] text-red-600 font-bold">الفرع المتقاعس (المورد)</p>
                                        </div>
                                    </div>
                                    <span className="bg-red-600 text-white px-3 py-1.5 rounded-xl font-black text-sm shadow-red-200 shadow-md">{item.count} حالات فشل</span>
                                </div>
                                <div className="space-y-2 mt-2 bg-white/50 p-2 rounded-xl border border-red-100/50">
                                    {item.reqs.map(r => (
                                        <div key={r.id} className="bg-white p-3 rounded-lg border border-slate-100 text-xs flex justify-between items-center hover:border-red-200 transition-colors">
                                            <div className="flex items-center gap-3">
                                                <span className="font-mono text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100">{new Date(r.createdAt).toLocaleTimeString('ar-EG', {hour:'2-digit', minute:'2-digit'})}</span>
                                                <span className="font-bold text-slate-800 text-sm">{products.find(p => p.code === r.productCode)?.name || r.productCode}</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-md">
                                                <span className="text-slate-400 text-[10px] font-black">طلب من:</span>
                                                <span className="font-bold text-slate-700">{branches.find(b => b.id === r.requesterBranchId)?.name}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))
                    )}
                </div>
                <div className="pt-4 border-t border-slate-100 shrink-0">
                    <button onClick={() => setShowExpiredReport(false)} className="w-full bg-slate-900 text-white py-3 rounded-xl font-bold hover:bg-black transition shadow-lg">إغلاق التقرير</button>
                </div>
            </div>
        </div>
      )}

    </div>
  );
};

const StatBox = ({ title, value, icon, color, isAlert, onClick, className }: { title: string, value: any, icon: any, color: string, isAlert?: boolean, onClick?: () => void, className?: string }) => (
    <div onClick={onClick} className={`bg-white p-5 rounded-3xl border-2 ${color} ${isAlert ? 'animate-pulse ring-4 ring-red-50' : 'shadow-sm'} transition-all hover:shadow-lg ${className || ''}`}>
        <div className="flex justify-between items-start mb-4">
            <div className="p-3 bg-slate-50 rounded-2xl">{icon}</div>
            {isAlert && <span className="text-[9px] font-black bg-red-600 text-white px-2 py-0.5 rounded-full animate-bounce">انتبه</span>}
        </div>
        <div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{title}</p>
            <p className="text-2xl font-black text-slate-900 tracking-tighter">{value}</p>
        </div>
    </div>
);

const TabBtn = ({ active, onClick, label, icon, isAlert }: { active: boolean, onClick: () => void, label: string, icon: any, isAlert?: boolean }) => (
    <button onClick={onClick} className={`px-6 py-2.5 rounded-xl font-black text-xs transition-all flex items-center gap-2 whitespace-nowrap ${active ? 'bg-slate-900 text-white shadow-xl' : 'text-slate-500 hover:bg-slate-50'} ${isAlert ? 'animate-pulse text-amber-600' : ''}`}>
        {icon} {label}
        {isAlert && <span className="w-2 h-2 rounded-full bg-red-500"></span>}
    </button>
);

const StatusBadge: React.FC<{ status: RequestStatus }> = ({ status }) => {
    const styles = { [RequestStatus.PENDING]: "bg-yellow-100 text-yellow-800", [RequestStatus.APPROVED]: "bg-blue-100 text-blue-800", [RequestStatus.DISTRIBUTION]: "bg-purple-100 text-purple-800", [RequestStatus.ASSIGNED]: "bg-indigo-100 text-indigo-800", [RequestStatus.PICKED_UP]: "bg-orange-100 text-orange-800", [RequestStatus.DELIVERED]: "bg-teal-100 text-teal-800", [RequestStatus.COMPLETED]: "bg-green-100 text-green-800", [RequestStatus.EXPIRED]: "bg-red-100 text-red-800", [RequestStatus.REJECTED]: "bg-red-100 text-red-800", [RequestStatus.CANCELLED]: "bg-gray-100 text-gray-600 line-through", [RequestStatus.AWAITING_AREA_APPROVAL]: "bg-amber-100 text-amber-800 border border-amber-200" };
    const labels = { [RequestStatus.PENDING]: "قيد الانتظار", [RequestStatus.APPROVED]: "تمت الموافقة", [RequestStatus.DISTRIBUTION]: "في التوزيع", [RequestStatus.ASSIGNED]: "مع المندوب", [RequestStatus.PICKED_UP]: "جاري التوصيل", [RequestStatus.DELIVERED]: "تم التوصيل", [RequestStatus.COMPLETED]: "مكتملة", [RequestStatus.EXPIRED]: "فشل (تجاوز الوقت)", [RequestStatus.REJECTED]: "مرفوض", [RequestStatus.CANCELLED]: "ملغي", [RequestStatus.AWAITING_AREA_APPROVAL]: "بانتظار المنطقة" };
    return <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black ${styles[status]}`}>{labels[status]}</span>;
};

export default AreaManagerView;

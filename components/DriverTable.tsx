
import React, { useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { DriverRoute, StopType, RoutePoint, UserRole } from '../types';
import { 
  Clock, 
  Navigation, 
  CheckCircle, 
  Download, 
  MapPin, 
  ArrowUpCircle, 
  ArrowDownCircle, 
  Layers, 
  RefreshCw, 
  Search, 
  Truck, 
  Hourglass, 
  UserCheck, 
  ChevronDown, 
  Check, 
  Timer, 
  MapPinned, 
  Box, 
  Info,
  CircleDot,
  Circle,
  ArrowRightLeft,
  X,
  ArrowRight,
  RotateCcw
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface DriverTableProps {
  routes: DriverRoute[];
  onRefresh: () => void;
}

const DriverTable: React.FC<DriverTableProps> = ({ routes, onRefresh }) => {
  const { users, transferShipments, unassignRequests, addNotification, requests, branches } = useStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState<string>('ALL');
  
  // Transfer Modal State
  const [transferModal, setTransferModal] = useState<{
      taskIds: string[],
      currentDriverId: string,
      locationName: string,
      type: string,
      isBulk: boolean // New flag to distinguish UI text
  } | null>(null);
  const [newDriverId, setNewDriverId] = useState('');

  // Return to Pool Modal State
  const [returnModal, setReturnModal] = useState<{
      taskIds: string[],
      locationName: string,
      type: string,
      isBulk: boolean
  } | null>(null);

  const availableDrivers = users.filter(u => u.role === UserRole.DELIVERY && u.isAvailable !== false);

  const activeRoutes = routes.filter(r => r.stops.length > 0);

  const filteredRoutes = useMemo(() => {
    return activeRoutes.filter(route => {
        const lowerTerm = searchTerm.toLowerCase();
        // Search in Driver Name OR in any of the stops' Order IDs
        const matchesSearch = 
            route.driverName.toLowerCase().includes(lowerTerm) ||
            route.stops.some(stop => stop.orderId && stop.orderId.toLowerCase().includes(lowerTerm));
            
        const matchesSelection = selectedDriverId === 'ALL' || route.driverId === selectedDriverId;
        return matchesSearch && matchesSelection;
    });
  }, [activeRoutes, searchTerm, selectedDriverId]);

  const fleetStats = useMemo(() => {
      const totalDrivers = activeRoutes.length;
      const totalStops = activeRoutes.reduce((acc, r) => acc + r.stops.length, 0);
      const totalDistance = activeRoutes.reduce((acc, r) => acc + r.totalDistanceKm, 0);
      const completedStops = activeRoutes.reduce((acc, r) => acc + r.stops.filter(s => s.status === 'completed').length, 0);
      const completionRate = totalStops > 0 ? Math.round((completedStops / totalStops) * 100) : 0;
      return { totalDrivers, totalStops, totalDistance, completionRate };
  }, [activeRoutes]);

  const handleExport = () => {
    const flatData: any[] = [];
    filteredRoutes.forEach(route => {
      route.stops.forEach((stop, index) => {
        // Resolve Request Details for Export
        const req = requests.find(r => r.id === stop.taskId);
        const sourceName = branches.find(b => b.id === req?.targetBranchId)?.name || 'غير معروف';
        const targetName = branches.find(b => b.id === req?.requesterBranchId)?.name || 'غير معروف';

        flatData.push({
          "السائق": route.driverName,
          "نقطة الانطلاق": route.startLocationName || "غير محددة",
          "ترتيب المهمة": index + 1,
          "نوع المهمة": stop.type === 'PICKUP' ? 'استلام' : 'تسليم',
          "الفرع الحالي": stop.locationName,
          "المصدر (From)": sourceName,
          "المستلم (To)": targetName,
          "رقم الإذن": stop.orderId,
          "المحتويات": stop.items?.map(i => `${i.name} (${i.quantity})`).join(', '),
          "الحالة": stop.status === 'completed' ? 'تمت' : (stop.status === 'arrived' ? 'في الموقع' : 'معلقة')
        });
      });
    });

    const ws = XLSX.utils.json_to_sheet(flatData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "جداول التشغيل");
    XLSX.writeFile(wb, `Driver_Routes_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const initiateTransfer = (taskIds: string[], currentDriverId: string, locationName: string, type: string) => {
      setTransferModal({ 
          taskIds, 
          currentDriverId, 
          locationName, 
          type,
          isBulk: taskIds.length > 1 
      });
      setNewDriverId('');
  };

  const confirmTransfer = async () => {
      if (transferModal && newDriverId) {
          try {
              await transferShipments(transferModal.taskIds, newDriverId);
              addNotification("تم نقل المهام بنجاح", "success");
              setTransferModal(null);
              onRefresh(); // Trigger refresh if needed, usually Firestore syncs automatically
          } catch (e) {
              addNotification("حدث خطأ أثناء النقل", "error");
          }
      }
  };

  const initiateReturn = (taskIds: string[], locationName: string, type: string) => {
      setReturnModal({
          taskIds,
          locationName,
          type,
          isBulk: taskIds.length > 1
      });
  };

  const confirmReturn = async () => {
      if (returnModal) {
          try {
              await unassignRequests(returnModal.taskIds);
              addNotification("تم إرجاع المهام للمجمع بنجاح", "success");
              setReturnModal(null);
              onRefresh();
          } catch (e) {
              addNotification("حدث خطأ أثناء الإرجاع", "error");
          }
      }
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden relative">
      {/* Fleet Summary Header */}
      <div className="bg-slate-900 text-white p-4 flex flex-wrap gap-6 items-center justify-between">
          <div className="flex items-center gap-4">
              <div className="bg-slate-800 p-2 rounded-lg">
                  <Truck size={24} className="text-orange-500" />
              </div>
              <div>
                  <h3 className="font-black text-lg leading-none mb-1">تحليل الأسطول النشط</h3>
                  <div className="text-[10px] text-slate-400 flex gap-3 font-black uppercase tracking-widest">
                      <span>{fleetStats.totalDrivers} مناديب نشطين</span>
                      <span className="text-slate-600">|</span>
                      <span>{fleetStats.totalStops} مهام جارية</span>
                  </div>
              </div>
          </div>
          
          <div className="flex gap-6 text-center">
              <div>
                  <p className="text-[10px] text-slate-400 mb-1 font-black uppercase">إجمالي المسافة</p>
                  <p className="text-lg font-mono font-black text-orange-400">{fleetStats.totalDistance.toFixed(1)} <span className="text-xs">كم</span></p>
              </div>
              <div className="w-px bg-slate-700 h-8 mt-1"></div>
              <div>
                  <p className="text-[10px] text-slate-400 mb-1 font-black uppercase">نسبة الإنجاز</p>
                  <p className="text-lg font-mono font-black text-green-400">{fleetStats.completionRate}%</p>
              </div>
          </div>
      </div>

      {/* Filters Header */}
      <div className="p-3 border-b border-slate-100 bg-slate-50 flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-3 flex-1">
          <div className="relative min-w-[220px]">
            <UserCheck className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <select 
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              className="w-full pr-9 pl-3 py-2 text-xs font-black bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 transition-all appearance-none cursor-pointer shadow-sm"
            >
                <option value="ALL">كل المناديب النشطين</option>
                {activeRoutes.map(r => (
                    <option key={r.driverId} value={r.driverId}>{r.driverName}</option>
                ))}
            </select>
            <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={14} />
          </div>

          <div className="relative group flex-1 max-w-xs">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="بحث بالاسم أو رقم الإذن..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pr-9 pl-3 py-2 text-xs font-bold border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 transition-all shadow-sm"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button 
            onClick={onRefresh}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-black rounded-lg transition shadow-sm active:scale-95"
          >
            <RefreshCw size={14} />
            تحديث
          </button>
          <button 
            onClick={handleExport}
            disabled={filteredRoutes.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-lg transition shadow-md disabled:opacity-50 active:scale-95"
          >
            <Download size={14} />
            تصدير إكسل
          </button>
        </div>
      </div>

      {/* Main Table Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <table className="w-full text-right text-sm">
          <thead className="bg-slate-100 text-slate-900 sticky top-0 font-black border-b border-slate-200 z-10">
            <tr>
              <th className="p-4">المندوب</th>
              <th className="p-4">نقطة الانطلاق</th>
              <th className="p-4 text-center">الإنجاز</th>
              <th className="p-4">المهام</th>
              <th className="p-4">المسافة</th>
              <th className="p-4">الحالة</th>
              <th className="p-4 text-center">المسار التفصيلي</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRoutes.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-16 text-center text-slate-400 font-bold italic">لا توجد مسارات نشطة تطابق معايير البحث</td>
              </tr>
            ) : (
              filteredRoutes.map((route) => {
                const completedCount = route.stops.filter(s => s.status === 'completed').length;
                const progress = Math.round((completedCount / route.stops.length) * 100);

                const groupedStops = route.stops.reduce((acc: any[], stop) => {
                    const lastGroup = acc[acc.length - 1];
                    if (lastGroup && lastGroup.locationName === stop.locationName) {
                        lastGroup.stops.push(stop);
                        if (stop.taskId) lastGroup.allTaskIds.push(stop.taskId); // Collect task IDs
                        lastGroup.totalWaitTime += stop.waitTime;
                        if (stop.status === 'arrived') lastGroup.hasActivePresence = true;
                    } else {
                        acc.push({
                            locationName: stop.locationName,
                            totalWaitTime: stop.waitTime,
                            hasActivePresence: stop.status === 'arrived',
                            location: stop.location,
                            type: stop.type, // Approximate type for group
                            stops: [stop],
                            allTaskIds: stop.taskId ? [stop.taskId] : []
                        });
                    }
                    return acc;
                }, []);

                return (
                <tr key={route.driverId} className="hover:bg-slate-50 transition-colors group/row">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-xs font-black shadow-lg" style={{ backgroundColor: route.color }}>
                            {route.driverName.charAt(0)}
                        </div>
                        <span className="font-black text-slate-900">{route.driverName}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded-md border border-indigo-100 w-fit">
                        <MapPinned size={12} />
                        {route.startLocationName || "غير محددة"}
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="w-28 bg-slate-200 rounded-full h-2 overflow-hidden shadow-inner border border-slate-300">
                        <div className={`h-full rounded-full transition-all duration-1000 ease-out ${progress === 100 ? 'bg-emerald-500' : 'bg-orange-500'}`} style={{ width: `${progress}%` }}></div>
                      </div>
                      <span className="text-[9px] font-black text-slate-500 font-mono tracking-tighter">{progress}% مكتمل</span>
                    </div>
                  </td>
                  <td className="p-4">
                      <span className="bg-white text-slate-800 px-2.5 py-1 rounded-lg text-[10px] font-black border border-slate-200 shadow-sm">{route.stops.length} محطة</span>
                  </td>
                  <td className="p-4 font-black font-mono text-[11px] text-slate-600">{route.totalDistanceKm.toFixed(1)} km</td>
                  <td className="p-4">
                    {route.status === 'overloaded' ? (
                      <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 text-[10px] font-black border border-red-200 shadow-sm">مزدحم جداً</span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black border border-emerald-200 shadow-sm">طبيعي</span>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <details className="cursor-pointer group relative">
                      <summary className="list-none text-orange-600 font-black text-[11px] hover:text-orange-700 hover:underline flex items-center justify-center gap-1 transition-colors">
                         <Navigation size={13}/> عرض الخطة التفصيلية
                      </summary>
                      <div className="mt-3 text-xs text-slate-900 bg-white p-5 rounded-2xl absolute z-[100] w-[480px] shadow-2xl border border-slate-200 hidden group-open:block left-0 max-h-[600px] overflow-y-auto ring-4 ring-black/5 animate-fade-in custom-scrollbar">
                         <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4 sticky top-0 bg-white z-20">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-slate-900 text-white rounded-lg shadow-sm"><Layers size={16}/></div>
                                <div>
                                    <h4 className="font-black text-slate-800 text-sm leading-none mb-1">مسار: {route.driverName}</h4>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">خطة التحركات الحالية</p>
                                </div>
                            </div>
                            <span className="text-[9px] font-black text-slate-400 bg-slate-50 px-2 py-1 rounded-md border">{new Date().toLocaleTimeString('ar-EG')}</span>
                         </div>
                         
                         <div className="space-y-0 relative border-r-2 border-slate-100 mr-2.5 pr-6">
                          {groupedStops.map((group, groupIdx) => (
                            <div key={groupIdx} className="relative pb-6 last:pb-0">
                              {/* Connector Point */}
                              <div className={`absolute -right-[34px] top-4 w-6 h-6 rounded-full border-4 border-white shadow-md z-10 flex items-center justify-center transition-all ${group.hasActivePresence ? 'bg-blue-600 animate-pulse scale-110' : 'bg-slate-300'}`}>
                                  {group.hasActivePresence ? <CircleDot size={10} className="text-white"/> : <div className="w-1.5 h-1.5 rounded-full bg-white"></div>}
                              </div>
                              
                              <div className={`rounded-xl border transition-all overflow-hidden ${group.hasActivePresence ? 'border-blue-200 bg-blue-50/30 shadow-md' : 'border-slate-200 bg-white shadow-sm'}`}>
                                <div className={`p-3 border-b flex justify-between items-center ${group.hasActivePresence ? 'bg-blue-50/50 border-blue-100' : 'bg-slate-50/50 border-slate-100'}`}>
                                    <div className="flex items-center gap-2">
                                        <div className={`p-1.5 rounded-lg ${group.hasActivePresence ? 'bg-blue-100 text-blue-600' : 'bg-white text-slate-500 shadow-sm'}`}>
                                            <MapPin size={14} />
                                        </div>
                                        <div>
                                            <span className="font-black text-xs text-slate-900 block">{group.locationName}</span>
                                            <div className="flex items-center gap-2 mt-0.5">
                                                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1"><Clock size={10}/> انتظار: {group.totalWaitTime}د</span>
                                                {group.hasActivePresence && <span className="text-[9px] font-black text-white bg-blue-600 px-1.5 py-0.5 rounded">في الموقع</span>}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-black text-slate-400 bg-white px-2 py-1 rounded border border-slate-100 shadow-sm">{group.stops.length} مهام</span>
                                        <button 
                                            onClick={(e) => { e.preventDefault(); initiateTransfer(group.allTaskIds, route.driverId, group.locationName, group.type); }}
                                            className="p-1.5 bg-white text-blue-600 border border-blue-100 rounded hover:bg-blue-50 transition shadow-sm"
                                            title="نقل المهمة بالكامل (جميع الأذونات)"
                                        >
                                            <ArrowRightLeft size={14}/>
                                        </button>
                                        <button 
                                            onClick={(e) => { e.preventDefault(); initiateReturn(group.allTaskIds, group.locationName, group.type); }}
                                            className="p-1.5 bg-white text-amber-600 border border-amber-100 rounded hover:bg-amber-50 transition shadow-sm"
                                            title="إرجاع للمجمع (لعدم توافر مندوب)"
                                        >
                                            <RotateCcw size={14}/>
                                        </button>
                                    </div>
                                </div>

                                <div className="divide-y divide-slate-100/50">
                                    {group.stops.map((stop: RoutePoint, idx: number) => {
                                        let statusIcon = <Circle size={14} className="text-slate-300"/>;
                                        let statusText = "معلق";
                                        let statusClass = "text-slate-400 bg-slate-50 border-slate-100";

                                        if (stop.status === 'completed') {
                                            statusIcon = <CheckCircle size={14} className="text-white"/>;
                                            statusText = "تمت";
                                            statusClass = "text-emerald-700 bg-emerald-100 border-emerald-200";
                                        } else if (stop.status === 'arrived') {
                                            statusIcon = <Navigation size={14} className="text-white animate-pulse"/>;
                                            statusText = "جاري";
                                            statusClass = "text-blue-700 bg-blue-100 border-blue-200";
                                        }

                                        // Resolve Source & Target for this specific stop/task
                                        const req = requests.find(r => r.id === stop.taskId);
                                        const sourceName = branches.find(b => b.id === req?.targetBranchId)?.name;
                                        const targetName = branches.find(b => b.id === req?.requesterBranchId)?.name;

                                        return (
                                            <div key={idx} className={`p-3 flex items-start justify-between gap-3 hover:bg-slate-50/80 transition-colors ${stop.status === 'completed' ? 'opacity-60 bg-slate-50' : ''}`}>
                                                <div className="flex items-start gap-3 flex-1">
                                                    <div className={`mt-0.5 p-1.5 rounded-lg border shadow-sm ${stop.type === 'PICKUP' ? 'bg-orange-50 border-orange-100 text-orange-600' : 'bg-emerald-50 border-emerald-100 text-emerald-600'}`}>
                                                        {stop.type === 'PICKUP' ? <ArrowUpCircle size={14}/> : <ArrowDownCircle size={14}/>}
                                                    </div>
                                                    <div className="flex-1">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className={`text-[10px] font-black uppercase ${stop.type === 'PICKUP' ? 'text-orange-700' : 'text-emerald-700'}`}>{stop.type === 'PICKUP' ? 'استلام' : 'تسليم'}</span>
                                                            <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-1.5 rounded border">#{stop.orderId}</span>
                                                        </div>
                                                        
                                                        {/* Source & Target Display */}
                                                        {sourceName && targetName && (
                                                            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[9px] bg-slate-50/80 px-2 py-1 rounded border border-slate-100 w-fit">
                                                                <span className="text-slate-400">من:</span>
                                                                <span className="font-bold text-slate-700">{sourceName}</span>
                                                                <ArrowRight size={10} className="text-slate-300 mx-1"/>
                                                                <span className="text-slate-400">إلى:</span>
                                                                <span className="font-bold text-slate-700">{targetName}</span>
                                                            </div>
                                                        )}

                                                        <div className="flex flex-wrap gap-1">
                                                            {stop.items?.map((item: any, i: number) => (
                                                                <span key={i} className="text-[10px] font-bold text-slate-600 bg-white px-1.5 py-0.5 rounded border border-slate-100 flex items-center gap-1">
                                                                    <Box size={8} className="text-slate-400"/> {item.name} <span className="text-indigo-600">x{item.quantity}</span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                                
                                                <div className="flex flex-col items-end gap-1">
                                                    <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[9px] font-black ${statusClass}`}>
                                                        {statusIcon}
                                                        {statusText}
                                                    </div>
                                                    {stop.taskId && (
                                                        <div className="flex gap-1">
                                                            <button
                                                                onClick={(e) => { 
                                                                    e.preventDefault(); 
                                                                    initiateTransfer([stop.taskId!], route.driverId, group.locationName, group.type); 
                                                                }}
                                                                className="text-slate-400 hover:text-blue-600 transition p-1 bg-white border border-slate-100 rounded-md shadow-sm"
                                                                title="نقل هذا الإذن فقط"
                                                            >
                                                                <ArrowRightLeft size={10}/>
                                                            </button>
                                                            <button
                                                                onClick={(e) => { 
                                                                    e.preventDefault(); 
                                                                    initiateReturn([stop.taskId!], group.locationName, group.type); 
                                                                }}
                                                                className="text-slate-400 hover:text-amber-600 transition p-1 bg-white border border-slate-100 rounded-md shadow-sm"
                                                                title="إرجاع هذا الإذن للمجمع"
                                                            >
                                                                <RotateCcw size={10}/>
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                              </div>
                            </div>
                          ))}
                         </div>
                         
                         {/* Route Summary Footer */}
                         <div className="mt-4 pt-4 border-t border-slate-100 flex justify-between items-center bg-slate-50 -mx-5 -mb-5 p-4 rounded-b-2xl">
                            <div className="text-center flex-1 border-l border-slate-200 first:border-0">
                                <p className="text-[9px] font-black text-slate-400 uppercase mb-0.5">المسافة الكلية</p>
                                <p className="text-xs font-mono font-black text-slate-900">{route.totalDistanceKm.toFixed(1)} كم</p>
                            </div>
                            <div className="text-center flex-1 border-l border-slate-200">
                                <p className="text-[9px] font-black text-slate-400 uppercase mb-0.5">زمن الرحلة</p>
                                <p className="text-xs font-mono font-black text-slate-900">~ {Math.round(route.totalDistanceKm * 3)} د</p>
                            </div>
                            <div className="text-center flex-1 border-l border-slate-200">
                                <p className="text-[9px] font-black text-slate-400 uppercase mb-0.5">إجمالي التوقف</p>
                                <p className="text-xs font-mono font-black text-slate-900">{groupedStops.reduce((sum, g) => sum + g.totalWaitTime, 0)} د</p>
                            </div>
                         </div>
                      </div>
                    </details>
                  </td>
                </tr>
              );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Transfer Modal */}
      {transferModal && (
          <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-blue-500">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                          <ArrowRightLeft className="text-blue-500" />
                          نقل الرحلة/المهمة
                      </h3>
                      <button onClick={() => setTransferModal(null)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
                  </div>
                  
                  <div className="bg-slate-50 p-4 rounded-xl mb-6 border border-slate-100">
                      <p className="text-xs font-bold text-slate-500 mb-1">المهمة الحالية:</p>
                      <p className="font-black text-slate-900 text-sm">{transferModal.type === 'PICKUP' ? 'استلام' : 'تسليم'} من {transferModal.locationName}</p>
                      <p className="text-[10px] text-slate-400 mt-1 font-bold">
                          {transferModal.isBulk 
                              ? `${transferModal.taskIds.length} شحنات محددة للنقل (المهمة كاملة)` 
                              : `شحنة واحدة محددة للنقل (إذن مفرد)`
                          }
                      </p>
                  </div>

                  <div className="mb-6">
                      <label className="text-xs font-bold text-slate-500 block mb-2">اختر المندوب الجديد</label>
                      <select 
                          className="w-full p-3 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                          value={newDriverId}
                          onChange={(e) => setNewDriverId(e.target.value)}
                      >
                          <option value="" disabled>-- اختر مندوب --</option>
                          {availableDrivers.filter(d => d.id !== transferModal.currentDriverId).map(d => (
                              <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                      </select>
                  </div>

                  <button 
                      onClick={confirmTransfer}
                      disabled={!newDriverId}
                      className="w-full bg-blue-600 text-white py-3 rounded-xl font-black shadow-lg hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                      <CheckCircle size={18} />
                      تأكيد النقل
                  </button>
              </div>
          </div>
      )}

      {/* Return to Pool Modal */}
      {returnModal && (
          <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-amber-500">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                          <RotateCcw className="text-amber-500" />
                          إرجاع للمجمع
                      </h3>
                      <button onClick={() => setReturnModal(null)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
                  </div>
                  
                  <div className="bg-amber-50 p-4 rounded-xl mb-6 border border-amber-100">
                      <p className="text-xs font-bold text-amber-700 mb-2">هل أنت متأكد من إرجاع هذه المهام؟</p>
                      <p className="font-black text-slate-900 text-sm mb-1">{returnModal.type === 'PICKUP' ? 'استلام' : 'تسليم'} من {returnModal.locationName}</p>
                      <p className="text-[10px] text-slate-500 mt-1 font-bold">
                          {returnModal.isBulk 
                              ? `${returnModal.taskIds.length} شحنات سيتم إرجاعها لقائمة الانتظار` 
                              : `شحنة واحدة سيتم إرجاعها لقائمة الانتظار`
                          }
                      </p>
                      <p className="text-[10px] text-amber-600 mt-2 font-bold bg-white/50 p-2 rounded border border-amber-200">
                          ملاحظة: ستصبح هذه المهام متاحة لإعادة التعيين في قائمة "شحنات مجمعة".
                      </p>
                  </div>

                  <button 
                      onClick={confirmReturn}
                      className="w-full bg-amber-500 text-white py-3 rounded-xl font-black shadow-lg hover:bg-amber-600 transition flex items-center justify-center gap-2"
                  >
                      <CheckCircle size={18} />
                      تأكيد الإرجاع
                  </button>
              </div>
          </div>
      )}

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fade-in { animation: fadeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
      `}</style>
    </div>
  );
};

export default DriverTable;

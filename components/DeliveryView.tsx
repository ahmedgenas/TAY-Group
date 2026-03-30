
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { RequestStatus, StopType, TransferRequest } from '../types';
import { 
  MapPin, 
  CheckSquare, 
  Package, 
  Navigation, 
  Clock, 
  Map as MapIcon, 
  ListOrdered, 
  Snowflake, 
  Bike, 
  ChevronDown, 
  ChevronUp, 
  Box, 
  ArrowDownCircle, 
  ArrowUpCircle, 
  LocateFixed, 
  Power,
  RefreshCw,
  Store,
  AlertTriangle,
  Activity,
  Timer
} from 'lucide-react';

const DeliveryView: React.FC = () => {
  const { currentUser, requests, branches, products, confirmPickup, completeDelivery, updateUserLocation, updateUser, addNotification, dbError } = useStore();
  const [confirmModal, setConfirmModal] = useState<{ taskIds: string[], type: StopType, locationName: string, batchLabel: string, location: { lat: number, lng: number } } | null>(null);
  const [viewMode, setViewMode] = useState<'LIST' | 'MAP'>('LIST');
  const [showItemsDetails, setShowItemsDetails] = useState<string | null>(null);
  const [followMode, setFollowMode] = useState(true);
  
  const [isTogglingShift, setIsTogglingShift] = useState(false);
  const [isStartShiftModalOpen, setIsStartShiftModalOpen] = useState(false);
  const [selectedStartBranchId, setSelectedStartBranchId] = useState('');

  const [isTracking, setIsTracking] = useState(true);
  const [driverLocation, setDriverLocation] = useState<{lat: number, lng: number} | null>(null);
  
  // Real-time Traffic Data State
  const [trafficInfo, setTrafficInfo] = useState<{
      distanceText: string;
      durationText: string;
      durationValue: number; // seconds
      hasTrafficData: boolean;
  } | null>(null);
  const [isFetchingTraffic, setIsFetchingTraffic] = useState(false);

  const lastUpdateRef = useRef<number>(0);
  const lastSavedLocationRef = useRef<{lat: number, lng: number} | null>(null);
  const lastTrafficFetchRef = useRef<number>(0); // To throttle API calls

  const mapRef = useRef<HTMLDivElement>(null);
  const googleMapRef = useRef<any>(null);
  const directionsRendererRef = useRef<any>(null);
  const driverMarkerRef = useRef<any>(null);
  const [mapError, setMapError] = useState(false);

  // Force disable tracking if quota exceeded
  useEffect(() => {
      if (dbError === 'QUOTA_EXCEEDED') {
          setIsTracking(false);
      }
  }, [dbError]);

  // Simplified Toggle Shift Logic
  const handleToggleShift = async () => {
      if (!currentUser) return;
      
      if (!currentUser.isAvailable) {
          // Going Online -> Open Modal
          setSelectedStartBranchId('');
          setIsStartShiftModalOpen(true);
      } else {
          // Going Offline -> Direct Update
          setIsTogglingShift(true);
          try {
              await updateUser(currentUser.id, { isAvailable: false });
              addNotification("تم إنهاء الوردية (Offline)", "info");
          } catch (error) {
              addNotification("حدث خطأ أثناء تحديث الحالة", "error");
          } finally {
              setIsTogglingShift(false);
          }
      }
  };

  const handleConfirmStartShift = async () => {
      if (!currentUser) return;
      if (!selectedStartBranchId) {
          addNotification("يرجى اختيار فرع الانطلاق", "warning");
          return;
      }

      const branch = branches.find(b => b.id === selectedStartBranchId);
      if (!branch) return;

      setIsTogglingShift(true);
      try {
          await updateUser(currentUser.id, { 
              isAvailable: true,
              startLocation: {
                  name: branch.name,
                  lat: branch.location.lat,
                  lng: branch.location.lng
              }
          });
          addNotification(`تم بدء الوردية من ${branch.name}`, "success");
          setIsStartShiftModalOpen(false);
      } catch (error) {
          addNotification("حدث خطأ أثناء بدء الوردية", "error");
      } finally {
          setIsTogglingShift(false);
      }
  };

  // --- Fallback Constants ---
  const FALLBACK_SPEED_KMH = 25; // Slower average for city traffic if API fails

  const getDistanceKm = (loc1: {lat: number, lng: number}, loc2: {lat: number, lng: number}) => {
    if (!loc1 || !loc2) return 9999;
    const R = 6371; 
    const dLat = (loc2.lat - loc1.lat) * (Math.PI / 180);
    const dLon = (loc2.lng - loc1.lng) * (Math.PI / 180);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(loc1.lat * (Math.PI / 180)) * Math.cos(loc2.lat * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const estimateFallbackETA = (distanceKm: number) => {
      const timeInMinutes = (distanceKm / FALLBACK_SPEED_KMH) * 60 + 5; // +5 mins buffer
      return Math.round(timeInMinutes);
  };

  const routeStops = (() => {
      const myTasks = requests.filter(r => r.driverId === currentUser?.id);
      // Map key: "BRANCH_ID" + "TYPE" (PICKUP/DELIVER)
      const stopsMap = new Map<string, any>();

      myTasks.forEach(task => {
          let type: 'PICKUP' | 'DELIVER' | null = null;
          let targetBranchId = '';

          if (task.status === RequestStatus.ASSIGNED) {
              type = 'PICKUP';
              targetBranchId = task.targetBranchId;
          } else if (task.status === RequestStatus.PICKED_UP) {
              type = 'DELIVER';
              targetBranchId = task.requesterBranchId;
          }

          if (type && targetBranchId) {
              const branch = branches.find(b => b.id === targetBranchId);
              if (branch) {
                  const key = `${branch.id}_${type}`; 
                  
                  if (!stopsMap.has(key)) {
                      stopsMap.set(key, {
                          id: key,
                          branchId: branch.id,
                          type: type,
                          taskIds: [],
                          location: branch.location,
                          branchName: branch.name,
                          address: branch.address,
                          isFridge: false,
                          issueNumbers: new Set<string>(), // Use Set to avoid duplicate numbers
                          status: 'PENDING'
                      });
                  }

                  const stop = stopsMap.get(key);
                  const isFridge = products.find(p => p.code === task.productCode)?.isFridge || false;
                  
                  stop.taskIds.push(task.id);
                  if (isFridge) stop.isFridge = true;
                  if (task.issueNumber) stop.issueNumbers.add(task.issueNumber);
              }
          }
      });

      // Convert Map back to Array and format data
      const stops = Array.from(stopsMap.values()).map(stop => ({
          ...stop,
          issueNumber: stop.issueNumbers.size > 0 
              ? Array.from(stop.issueNumbers).join(', ') 
              : 'تجميعي'
      }));

      const currentPos = driverLocation || currentUser?.lastLocation || currentUser?.startLocation || {lat: 31.235, lng: 29.95};
      
      // Sort by distance from current location (TSP Greedy approach)
      return stops.sort((a, b) => getDistanceKm(currentPos, a.location) - getDistanceKm(currentPos, b.location));
  })();

  const currentStop = routeStops.length > 0 ? routeStops[0] : null;
  const nextStops = routeStops.slice(1);

  // --- Real-time Traffic Logic ---
  useEffect(() => {
      // Throttle: Don't fetch if updated less than 30 seconds ago
      const now = Date.now();
      if (now - lastTrafficFetchRef.current < 30000) return;

      if (!window.google || !driverLocation || !currentStop) {
          return;
      }

      setIsFetchingTraffic(true);
      const directionsService = new window.google.maps.DirectionsService();

      directionsService.route(
          {
              origin: driverLocation,
              destination: currentStop.location,
              travelMode: window.google.maps.TravelMode.DRIVING,
              drivingOptions: {
                  departureTime: new Date(), // Request real-time traffic
                  trafficModel: 'best_guess'
              }
          },
          (result, status) => {
              setIsFetchingTraffic(false);
              lastTrafficFetchRef.current = Date.now();

              if (status === window.google.maps.DirectionsStatus.OK && result && result.routes[0] && result.routes[0].legs[0]) {
                  const leg = result.routes[0].legs[0];
                  // Prefer duration_in_traffic if available
                  const durationData = leg.duration_in_traffic || leg.duration;
                  
                  setTrafficInfo({
                      distanceText: leg.distance?.text || '',
                      durationText: durationData?.text || '',
                      durationValue: durationData?.value || 0, // seconds
                      hasTrafficData: !!leg.duration_in_traffic
                  });
              } else {
                  console.warn('Directions request failed or no route found:', status);
                  // Fallback to null (will use estimation)
                  setTrafficInfo(null);
              }
          }
      );
  }, [driverLocation, currentStop?.id]); // Re-run when location changes markedly or stop changes

  useEffect(() => {
      // Strict check on isTracking and dbError
      if (!isTracking || !navigator.geolocation || dbError === 'QUOTA_EXCEEDED' || !currentUser?.isAvailable) return;
      
      const watchId = navigator.geolocation.watchPosition(
          (position) => {
              const { latitude, longitude } = position.coords;
              const newPos = { lat: latitude, lng: longitude };
              setDriverLocation(newPos);
              
              const now = Date.now();
              const timeDiff = now - lastUpdateRef.current;
              // OPTIMIZATION: Update only if > 60 seconds have passed
              if (timeDiff > 60000) {
                  // OPTIMIZATION: Update only if moved more than 50 meters (0.05 km)
                  const distanceMoved = lastSavedLocationRef.current 
                      ? getDistanceKm(lastSavedLocationRef.current, newPos) 
                      : 1; // force update if no last saved location
                  
                  if (distanceMoved > 0.05) {
                      updateUserLocation(latitude, longitude).catch(err => console.error("Loc update failed", err));
                      lastUpdateRef.current = now;
                      lastSavedLocationRef.current = newPos;
                  }
              }
          },
          () => console.error("GPS Error"),
          { enableHighAccuracy: true, timeout: 15000 }
      );
      return () => navigator.geolocation.clearWatch(watchId);
  }, [isTracking, dbError, currentUser?.isAvailable, updateUserLocation]);

  // --- GOOGLE MAPS INTEGRATION ---
  useEffect(() => {
      if (viewMode === 'MAP' && mapRef.current) {
          if (!window.google) {
              setMapError(true);
              return;
          }

          // Initialize Map if not already done
          if (!googleMapRef.current) {
              googleMapRef.current = new window.google.maps.Map(mapRef.current, {
                  center: driverLocation || { lat: 31.235, lng: 29.95 },
                  zoom: 14,
                  disableDefaultUI: true, // Clean look
                  styles: [
                      { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] } // Hide businesses
                  ]
              });

              const directionsRenderer = new window.google.maps.DirectionsRenderer({
                  map: googleMapRef.current,
                  suppressMarkers: false, // Let Google handle markers for Route
                  polylineOptions: {
                      strokeColor: "#3b82f6",
                      strokeWeight: 6
                  }
              });
              directionsRendererRef.current = directionsRenderer;
          }
      }
  }, [viewMode]);

  // --- Update Driver Marker ---
  useEffect(() => {
      if (viewMode === 'MAP' && googleMapRef.current && driverLocation) {
          if (!driverMarkerRef.current) {
              driverMarkerRef.current = new window.google.maps.Marker({
                  position: driverLocation,
                  map: googleMapRef.current,
                  icon: {
                      path: window.google.maps.SymbolPath.CIRCLE,
                      scale: 10,
                      fillColor: "#4285F4",
                      fillOpacity: 1,
                      strokeWeight: 3,
                      strokeColor: "white",
                  },
                  title: "موقعك الحالي"
              });
          } else {
              driverMarkerRef.current.setPosition(driverLocation);
          }

          if (followMode) {
              googleMapRef.current.panTo(driverLocation);
          }
      }
  }, [driverLocation, viewMode, followMode]);

  // --- Update Route Lines (Directions) ---
  useEffect(() => {
      if (viewMode === 'MAP' && googleMapRef.current && directionsRendererRef.current && driverLocation && routeStops.length > 0) {
          const directionsService = new window.google.maps.DirectionsService();
          
          const origin = driverLocation;
          // Destination is the *last* stop in the chain
          const destination = routeStops[routeStops.length - 1].location;
          // Waypoints are all stops *except* the last one
          const waypoints = routeStops.slice(0, -1).map(stop => ({
              location: stop.location,
              stopover: true
          }));

          directionsService.route(
              {
                  origin,
                  destination,
                  waypoints,
                  travelMode: window.google.maps.TravelMode.DRIVING,
                  optimizeWaypoints: false // Keep our sorted order
              },
              (result: any, status: any) => {
                  if (status === window.google.maps.DirectionsStatus.OK) {
                      directionsRendererRef.current.setDirections(result);
                  } else {
                      console.error(`Directions request failed due to ${status}`);
                  }
              }
          );
      }
  }, [routeStops, driverLocation, viewMode]);


  const handleConfirmAction = () => {
      if (confirmModal) {
          confirmModal.taskIds.forEach(id => confirmModal.type === 'PICKUP' ? confirmPickup(id) : completeDelivery(id));
          setConfirmModal(null);
          setTrafficInfo(null); // Reset traffic info for next stop
          addNotification(`تم تنفيذ العملية لعدد ${confirmModal.taskIds.length} شحنة بنجاح`, 'success');
      }
  };

  const openNav = (lat: number, lng: number) => {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
  };

  // --- Calculate Route Duration for Confirmation Modal ---
  const routeDurationStats = useMemo(() => {
      if (!confirmModal || confirmModal.type !== 'DELIVER') return null;
      
      const relatedRequests = requests.filter(r => confirmModal.taskIds.includes(r.id));
      // Find the earliest pickup time
      const pickupTimes = relatedRequests.map(r => r.pickedUpAt).filter(t => t !== undefined) as number[];
      
      if (pickupTimes.length === 0) return null;
      
      const startTime = Math.min(...pickupTimes);
      const now = Date.now();
      const diffMinutes = Math.round((now - startTime) / 60000);
      
      return {
          minutes: diffMinutes,
          isLong: diffMinutes > 60
      };
  }, [confirmModal, requests]);

  if (!currentUser) return null;

  return (
    <div className="flex flex-col h-screen bg-slate-50 overflow-hidden rtl select-none">
      {/* Header */}
      <header className="bg-slate-900 text-white px-5 py-4 shrink-0 flex justify-between items-center z-50 shadow-xl border-b border-white/5">
          <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-orange-500 rounded-xl flex items-center justify-center shadow-lg shadow-orange-500/20">
                    <Bike className="text-white" size={18} />
                </div>
                <div>
                    <h1 className="text-xl font-black tracking-tight leading-none">مسار التوصيل</h1>
                    <div className="flex items-center gap-1.5 mt-1">
                        <span className={`w-2 h-2 rounded-full ${currentUser.isAvailable ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></span>
                        <p className={`text-[10px] font-bold ${currentUser.isAvailable ? 'text-green-400' : 'text-red-400'}`}>{currentUser.isAvailable ? 'متاح (Online)' : 'غير متاح (Offline)'}</p>
                    </div>
                </div>
              </div>
          </div>
          <div className="flex gap-2">
                <button 
                    onClick={handleToggleShift}
                    disabled={isTogglingShift}
                    className={`flex items-center gap-2 px-3 py-2 rounded-2xl transition-all shadow-lg active:scale-90 border disabled:opacity-50 disabled:cursor-not-allowed ${currentUser.isAvailable ? 'bg-red-600/20 text-red-400 border-red-500/30 hover:bg-red-600 hover:text-white' : 'bg-green-600/20 text-green-400 border-green-500/30 hover:bg-green-600 hover:text-white'}`}
                    title={currentUser.isAvailable ? "إنهاء الوردية" : "بدء الوردية"}
                >
                    {isTogglingShift ? <RefreshCw size={18} className="animate-spin" /> : <Power size={18} />}
                    <span className="text-[10px] font-black hidden sm:inline">{currentUser.isAvailable ? 'إنهاء' : 'بدء'}</span>
                </button>
                <button 
                    onClick={() => setViewMode(viewMode === 'LIST' ? 'MAP' : 'LIST')} 
                    className={`p-2.5 rounded-2xl transition-all shadow-lg active:scale-90 ${viewMode === 'MAP' ? 'bg-orange-500 text-white shadow-orange-500/20' : 'bg-slate-800 text-white'}`}
                >
                    {viewMode === 'LIST' ? <MapIcon size={22}/> : <ListOrdered size={22}/>}
                </button>
          </div>
      </header>

      {/* Content */}
      <main className="flex-1 overflow-y-auto relative pb-32">
          {/* OFFLINE STATE BANNER */}
          {!currentUser.isAvailable && (
              <div className="absolute inset-0 bg-slate-100 z-10 flex items-center justify-center p-6">
                  <div className="text-center opacity-70">
                      <div className="w-24 h-24 bg-slate-200 rounded-full flex items-center justify-center mx-auto mb-4">
                          <Power size={48} className="text-slate-400" />
                      </div>
                      <h3 className="text-xl font-black text-slate-500">أنت في وضع عدم الاتصال</h3>
                      <p className="text-sm font-bold text-slate-400 mt-2">اضغط على زر التشغيل في الأعلى لبدء الوردية واستقبال المهام.</p>
                  </div>
              </div>
          )}

          {routeStops.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 p-10 text-center animate-fade-in">
                  <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center shadow-sm mb-6"><CheckSquare size={48} className="text-green-500" /></div>
                  <h2 className="text-2xl font-black text-slate-800 mb-2">لا توجد مهام حالياً</h2>
                  <p className="text-sm font-bold leading-relaxed mb-6">أنت نشط ومتاح لتلقي مهام جديدة من قسم التوزيع.</p>
                  <div className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-full border border-green-200">
                      <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                      <span className="text-xs font-black">في انتظار التعيين...</span>
                  </div>
              </div>
          ) : viewMode === 'LIST' ? (
              <div className="p-4 space-y-6">
                  {currentStop && (
                      <section className="animate-fade-in">
                          <div className="flex items-center justify-between mb-3 px-1">
                              <div className="flex items-center gap-2">
                                <div className="w-2 h-2 rounded-full bg-orange-500"></div>
                                <h2 className="text-xs font-black text-slate-500 uppercase tracking-widest">الوجهة القادمة</h2>
                              </div>
                              {isFetchingTraffic && <span className="text-[10px] text-blue-500 flex items-center gap-1 font-bold animate-pulse"><Activity size={10}/> تحديث المرور</span>}
                          </div>
                          
                          <div className="bg-white rounded-[2rem] shadow-2xl border border-slate-100 overflow-hidden relative">
                              <div className={`py-3 px-6 flex justify-between items-center text-white font-black text-[11px] uppercase tracking-widest ${currentStop.type === 'PICKUP' ? 'bg-orange-500' : 'bg-emerald-600'}`}>
                                  <span className="flex items-center gap-2">
                                      {currentStop.type === 'PICKUP' ? <ArrowUpCircle size={14}/> : <ArrowDownCircle size={14}/>}
                                      {currentStop.type === 'PICKUP' ? `استلام مجمع (${currentStop.taskIds.length})` : `تسليم مجمع (${currentStop.taskIds.length})`}
                                  </span>
                                  <span className="bg-black/10 px-2 py-0.5 rounded-full font-mono truncate max-w-[100px]">{currentStop.issueNumber}</span>
                              </div>
                              
                              <div className="p-6">
                                  <div className="flex justify-between items-start mb-6">
                                      <div className="flex-1">
                                          <h3 className="text-3xl font-black text-slate-900 leading-tight mb-2">{currentStop.branchName}</h3>
                                          <div className="flex items-start gap-1.5 text-slate-500">
                                              <MapPin size={16} className="shrink-0 mt-1" />
                                              <p className="text-sm font-bold leading-relaxed">{currentStop.address}</p>
                                          </div>
                                      </div>
                                      <div className="flex flex-col gap-2 min-w-[100px]">
                                          <div className="bg-blue-50 p-3 rounded-2xl border border-blue-100 text-center shadow-sm">
                                              <span className="block text-2xl font-black text-blue-600 font-mono">
                                                {trafficInfo ? trafficInfo.distanceText : (driverLocation ? getDistanceKm(driverLocation, currentStop.location).toFixed(1) + ' كم' : '-')}
                                              </span>
                                              <span className="text-[9px] font-black text-blue-400 uppercase">المسافة</span>
                                          </div>
                                          <div className={`p-3 rounded-2xl border text-center shadow-sm ${trafficInfo?.hasTrafficData ? 'bg-purple-50 border-purple-100' : 'bg-orange-50 border-orange-100'}`}>
                                              <span className={`block text-2xl font-black font-mono ${trafficInfo?.hasTrafficData ? 'text-purple-600' : 'text-orange-600'}`}>
                                                {trafficInfo ? trafficInfo.durationText : (driverLocation ? estimateFallbackETA(getDistanceKm(driverLocation, currentStop.location)) + ' د' : '-')}
                                              </span>
                                              <span className={`text-[9px] font-black uppercase ${trafficInfo?.hasTrafficData ? 'text-purple-400' : 'text-orange-400'}`}>
                                                  {trafficInfo?.hasTrafficData ? 'زمن (زحام)' : 'زمن (تقديري)'}
                                              </span>
                                          </div>
                                      </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-3 mb-6">
                                      <button onClick={() => openNav(currentStop.location.lat, currentStop.location.lng)} className="col-span-2 bg-slate-900 text-white py-4 rounded-2xl font-black text-lg flex items-center justify-center gap-3 shadow-xl active:scale-95 transition-transform hover:bg-black">
                                          <Navigation size={22} />
                                          بدء الملاحة (Google Maps)
                                      </button>
                                      
                                      <button onClick={() => setShowItemsDetails(showItemsDetails === currentStop.id ? null : currentStop.id)} className="col-span-2 bg-slate-100 text-slate-700 py-3 rounded-2xl font-black text-xs flex items-center justify-center gap-2 border border-slate-200">
                                          <Box size={16} />
                                          {showItemsDetails === currentStop.id ? 'إخفاء المحتويات' : `عرض الأصناف (${currentStop.taskIds.length})`}
                                          {showItemsDetails === currentStop.id ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
                                      </button>
                                  </div>

                                  {showItemsDetails === currentStop.id && (
                                      <div className="space-y-2 bg-slate-50 p-4 rounded-3xl border border-slate-100 mb-6 animate-fade-in max-h-60 overflow-y-auto custom-scrollbar">
                                          {currentStop.taskIds.map(tid => {
                                              const t = requests.find(r => r.id === tid);
                                              const p = products.find(prod => prod.code === t?.productCode);
                                              return (
                                                  <div key={tid} className="flex justify-between items-center p-2 border-b border-white last:border-0">
                                                      <div className="flex items-center gap-2">
                                                          <span className="font-bold text-slate-800 text-sm">{p?.name}</span>
                                                          {p?.isFridge && <Snowflake size={14} className="text-blue-500 animate-pulse"/>}
                                                      </div>
                                                      <div className="flex items-center gap-2">
                                                          <span className="text-[10px] text-slate-400 font-mono">#{t?.issueNumber || 'N/A'}</span>
                                                          <span className="bg-white text-slate-900 px-2 py-0.5 rounded-lg border font-black text-xs">x{t?.issuedQuantity || t?.quantity}</span>
                                                      </div>
                                                  </div>
                                              )
                                          })}
                                      </div>
                                  )}
                              </div>
                          </div>
                      </section>
                  )}

                  {nextStops.length > 0 && (
                      <section className="animate-fade-in delay-100">
                          <div className="flex items-center gap-2 mb-4 px-1">
                              <div className="w-2 h-2 rounded-full bg-slate-300"></div>
                              <h2 className="text-xs font-black text-slate-500 uppercase tracking-widest">المحطات التالية ({nextStops.length})</h2>
                          </div>
                          
                          <div className="relative pr-4">
                              <div className="absolute top-0 right-[23px] bottom-0 w-1 bg-slate-200 rounded-full"></div>
                              
                              <div className="space-y-6">
                                  {nextStops.map((stop, idx) => {
                                      const dist = driverLocation ? getDistanceKm(driverLocation, stop.location) : 0;
                                      return (
                                      <div key={stop.id} className="relative flex items-start gap-6 group">
                                          <div className={`relative z-10 w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg border-4 border-slate-50 shrink-0 transition-transform group-active:scale-90 ${stop.type === 'PICKUP' ? 'bg-orange-400' : 'bg-emerald-500'}`}>
                                              {stop.type === 'PICKUP' ? <Package size={20}/> : <CheckSquare size={20}/>}
                                              <div className="absolute -top-2 -right-2 w-5 h-5 bg-white text-slate-900 text-[10px] font-black rounded-full flex items-center justify-center border-2 border-slate-50">{idx + 2}</div>
                                          </div>
                                          
                                          <div className="flex-1 bg-white p-4 rounded-3xl shadow-sm border border-slate-100 flex justify-between items-center">
                                              <div>
                                                  <h4 className="font-black text-slate-800 text-base">{stop.branchName}</h4>
                                                  <div className="flex items-center gap-2 mt-0.5">
                                                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded text-white ${stop.type === 'PICKUP' ? 'bg-orange-400' : 'bg-emerald-500'}`}>
                                                          {stop.type === 'PICKUP' ? 'استلام' : 'تسليم'}
                                                      </span>
                                                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">
                                                          {stop.taskIds.length} شحنة
                                                      </span>
                                                  </div>
                                              </div>
                                              <div className="text-left flex flex-col items-end">
                                                  <span className="text-xs font-black text-slate-900 font-mono">~{estimateFallbackETA(dist)} د</span>
                                                  <span className="text-[9px] text-slate-400 font-bold">{dist.toFixed(1)} كم</span>
                                              </div>
                                          </div>
                                      </div>
                                  )})}
                              </div>
                          </div>
                      </section>
                  )}
              </div>
          ) : (
              <div className="absolute inset-0 z-0 bg-slate-100">
                  <div ref={mapRef} className="w-full h-full google-map-container"></div>
                  
                  {mapError && (
                      <div className="absolute inset-0 bg-white/90 z-50 flex items-center justify-center p-6 text-center">
                          <div>
                              <AlertTriangle className="mx-auto text-red-500 mb-2" size={48}/>
                              <h3 className="text-lg font-black text-slate-800">خطأ في تحميل الخريطة</h3>
                              <p className="text-sm text-slate-500">يرجى التأكد من إضافة Google Maps API Key في ملف index.html</p>
                          </div>
                      </div>
                  )}

                  {/* Floating Map Controls */}
                  <div className="absolute top-4 right-4 z-[400] flex flex-col gap-3">
                        <button 
                            onClick={() => setFollowMode(!followMode)} 
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-2xl transition-all border-2 ${followMode ? 'bg-blue-600 text-white border-blue-400' : 'bg-white text-slate-600 border-slate-100'}`}
                            title="تتبع الموقع تلقائياً"
                        >
                            <LocateFixed size={22} className={followMode ? 'animate-pulse' : ''} />
                        </button>
                  </div>

                  {/* Distance/Time Overlay for MAP */}
                  {currentStop && driverLocation && (
                      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[400] w-[90%] max-w-sm">
                          <div className="bg-slate-900/90 backdrop-blur-md text-white p-4 rounded-3xl shadow-2xl border border-white/10 flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                  <div className={`p-2 rounded-xl ${currentStop.type === 'PICKUP' ? 'bg-orange-500' : 'bg-emerald-600'}`}>
                                      {currentStop.type === 'PICKUP' ? <Package size={20}/> : <CheckSquare size={20}/>}
                                  </div>
                                  <div>
                                      <p className="text-[10px] font-black uppercase text-slate-400 leading-none mb-1">الوجهة التالية</p>
                                      <p className="text-sm font-black truncate max-w-[120px]">{currentStop.branchName}</p>
                                  </div>
                              </div>
                              <div className="flex gap-4">
                                  <div className="text-center">
                                      <p className="text-[9px] font-black text-slate-500 uppercase">المسافة</p>
                                      <p className="text-base font-black font-mono">
                                          {trafficInfo ? trafficInfo.distanceText : getDistanceKm(driverLocation, currentStop.location).toFixed(1) + ' كم'}
                                      </p>
                                  </div>
                                  <div className="w-px h-8 bg-white/10 my-auto"></div>
                                  <div className="text-center">
                                      <p className="text-[9px] font-black text-slate-500 uppercase">زمن الوصول</p>
                                      <p className={`text-base font-black font-mono ${trafficInfo?.hasTrafficData ? 'text-purple-400' : 'text-orange-400'}`}>
                                          {trafficInfo ? trafficInfo.durationText : estimateFallbackETA(getDistanceKm(driverLocation, currentStop.location)) + ' د'}
                                      </p>
                                  </div>
                              </div>
                          </div>
                      </div>
                  )}
              </div>
          )}
      </main>

      {/* Start Shift Modal */}
      {isStartShiftModalOpen && (
        <div className="fixed inset-0 bg-black/70 z-[600] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-green-500">
                <div className="flex flex-col items-center text-center mb-6">
                    <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center text-green-600 mb-4 shadow-sm">
                        <Power size={32} />
                    </div>
                    <h3 className="text-xl font-black text-slate-900 mb-1">بدء الوردية</h3>
                    <p className="text-slate-500 text-sm font-bold">يرجى تحديد موقع انطلاقك لبدء استقبال المهام</p>
                </div>

                <div className="mb-6">
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">اختر الفرع الحالي (نقطة الانطلاق)</label>
                    <div className="relative">
                        <Store className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                        <select
                            className="w-full pr-10 pl-3 py-3 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-green-500 bg-slate-50 text-slate-900 appearance-none"
                            value={selectedStartBranchId}
                            onChange={(e) => setSelectedStartBranchId(e.target.value)}
                        >
                            <option value="" disabled>-- اختر الفرع --</option>
                            {branches.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                        <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                    </div>
                </div>

                <div className="flex gap-3">
                    <button 
                        onClick={handleConfirmStartShift}
                        disabled={isTogglingShift}
                        className="flex-1 bg-green-600 text-white py-3 rounded-xl font-black hover:bg-green-700 transition shadow-lg shadow-green-200 flex items-center justify-center gap-2"
                    >
                        {isTogglingShift ? <RefreshCw size={18} className="animate-spin" /> : <Power size={18} />}
                        تأكيد وبدء العمل
                    </button>
                    <button 
                        onClick={() => setIsStartShiftModalOpen(false)}
                        className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-xl font-black hover:bg-slate-200 transition"
                    >
                        إلغاء
                    </button>
                </div>
            </div>
        </div>
      )}

      {/* Confirm Bottom Button */}
      {currentStop && currentUser.isAvailable && (
          <div className="fixed bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-slate-50 via-slate-50/90 to-transparent z-[100]">
              <button 
                onClick={() => setConfirmModal({ taskIds: currentStop.taskIds, type: currentStop.type, locationName: currentStop.branchName, batchLabel: currentStop.issueNumber, location: currentStop.location })}
                className={`w-full py-5 rounded-[2rem] font-black text-xl text-white shadow-2xl flex items-center justify-center gap-4 active:scale-95 transition-all ${currentStop.type === 'PICKUP' ? 'bg-orange-600 shadow-orange-200 hover:bg-orange-700' : 'bg-emerald-600 shadow-emerald-200 hover:bg-emerald-700'}`}
              >
                  {currentStop.type === 'PICKUP' ? <Package size={28} /> : <CheckSquare size={28} />}
                  <span>{currentStop.type === 'PICKUP' ? `تأكيد استلام الكل (${currentStop.taskIds.length})` : `تأكيد تسليم الكل (${currentStop.taskIds.length})`}</span>
              </button>
          </div>
      )}

      {/* Confirmation Drawer */}
      {confirmModal && (
          <div className="fixed inset-0 bg-slate-900/80 z-[200] flex items-end justify-center backdrop-blur-md animate-fade-in">
            <div className="bg-white w-full max-w-lg rounded-t-[3rem] p-8 pb-10 border-t-8 border-slate-900 shadow-2xl slide-up relative">
                <div className="w-16 h-1.5 bg-slate-200 rounded-full mx-auto mb-8"></div>
                
                <div className="text-center mb-8">
                    <div className={`w-24 h-24 rounded-[2.5rem] flex items-center justify-center mx-auto mb-6 shadow-xl ${confirmModal.type === 'PICKUP' ? 'bg-orange-50 text-orange-600' : 'bg-emerald-50 text-emerald-600'}`}>
                        {confirmModal.type === 'PICKUP' ? <Package size={48} /> : <CheckSquare size={48} />}
                    </div>
                    <h3 className="text-3xl font-black text-slate-900 mb-2">
                        تأكيد {confirmModal.type === 'PICKUP' ? 'الاستلام المجمع' : 'التسليم المجمع'}
                    </h3>
                    <p className="text-slate-500 font-bold text-lg px-4 mb-4">
                        سيتم تنفيذ العملية على عدد <span className="text-slate-900 font-black">{confirmModal.taskIds.length} شحنات</span> في <span className="text-slate-900 font-black">{confirmModal.locationName}</span>
                    </p>
                    
                    {/* Route Duration Stats */}
                    {routeDurationStats && (
                        <div className={`mb-4 p-4 rounded-2xl border flex items-center justify-between ${routeDurationStats.isLong ? 'bg-red-50 border-red-100 text-red-800' : 'bg-blue-50 border-blue-100 text-blue-800'}`}>
                            <div className="flex items-center gap-2">
                                <Timer size={20} className={routeDurationStats.isLong ? 'text-red-500' : 'text-blue-500'} />
                                <span className="font-bold text-xs uppercase tracking-wider">وقت الرحلة الفعلي</span>
                            </div>
                            <span className="font-black font-mono text-xl">{routeDurationStats.minutes} <span className="text-sm">دقيقة</span></span>
                        </div>
                    )}

                    <div className="inline-flex items-center gap-2 bg-slate-100 px-4 py-2 rounded-full text-slate-600 text-sm font-black truncate max-w-full">
                        أرقام الأذونات: <span className="text-orange-600">{confirmModal.batchLabel}</span>
                    </div>
                </div>

                <div className="flex flex-col gap-4">
                    <button onClick={handleConfirmAction} className="w-full bg-slate-900 text-white py-5 rounded-3xl font-black text-xl hover:bg-black shadow-2xl active:scale-95 transition-transform">نعم، تم بنجاح</button>
                    <button onClick={() => setConfirmModal(null)} className="w-full bg-slate-100 text-slate-600 py-4 rounded-3xl font-black text-lg hover:bg-slate-200">رجوع</button>
                </div>
            </div>
          </div>
      )}
      
      <style>{`
        @keyframes slide-up { from { transform: translateY(100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        .slide-up { animation: slide-up 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
      `}</style>
    </div>
  );
};

export default DeliveryView;

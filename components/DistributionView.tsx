
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { RequestStatus, UserRole, User, Branch, TransferRequest, DriverRoute, RoutePoint } from '../types';
import { Truck, Map as MapIcon, List, Navigation, Bike, TableProperties, Users, MapPin, Power, Crosshair, Search, Clock, Snowflake, X, Info, ChevronRight, Ban, CheckCircle2, Zap, ZapOff, Timer, Package, Layers, Sparkles, RefreshCw, LocateFixed, MapPinned, Activity, TrendingUp, Edit2, Save, Radar, History, PlayCircle, AlertCircle, ShieldCheck, Store, UserCircle, ArrowUp, Route, Play, Pause, SkipForward, SkipBack } from 'lucide-react';
import * as L from 'leaflet';
import DriverTable from './DriverTable';

const DistributionView: React.FC = () => {
  const { requests, currentUser, users, branches, products, assignDriver, updateUser, addNotification } = useStore();
  const [viewMode, setViewMode] = useState<'LIST' | 'MAP' | 'ARCHIVE'>('MAP');
  const [listTab, setListTab] = useState<'PENDING' | 'ACTIVE_ROUTES' | 'DRIVERS'>('PENDING');
  
  // Search State for Batches
  const [batchSearchTerm, setBatchSearchTerm] = useState('');

  const [distMode, setDistMode] = useState<'MANUAL' | 'AUTO'>('MANUAL');
  const [nextAutoRun, setNextAutoRun] = useState<number>(Date.now() + 60 * 60 * 1000);
  const [timeLeft, setTimeLeft] = useState<string>('60:00');

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [isDistributing, setIsDistributing] = useState(false);
  
  const [editingLocDriver, setEditingLocDriver] = useState<User | null>(null);
  const [locForm, setLocForm] = useState({ name: '', lat: 0, lng: 0 });

  // Driver History Modal State
  const [historyModalDriver, setHistoryModalDriver] = useState<User | null>(null);

  // Archive State
  const [archiveDriverId, setArchiveDriverId] = useState<string>('');
  const [archiveDate, setArchiveDate] = useState<string>(new Date().toISOString().split('T')[0]);
  
  // Playback State
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [playbackProgress, setPlaybackProgress] = useState(0); // 0 to 100
  const animationRef = useRef<number | null>(null);

  // Admin Location State (Browser Geolocation)
  const [adminLocation, setAdminLocation] = useState<{lat: number, lng: number} | null>(null);

  const mapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const archiveMapRef = useRef<HTMLDivElement>(null);
  const archiveLayerGroupRef = useRef<L.LayerGroup | null>(null); // Separate layer group for archive
  
  // Refs for dynamic playback layers to avoid recreating them
  const playbackMarkerRef = useRef<L.Marker | null>(null);
  const playbackPathRef = useRef<L.Polyline | null>(null);

  const [autoFit, setAutoFit] = useState(true);
  const [mapReady, setMapReady] = useState(false);

  // Get Admin Location on Mount
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setAdminLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        (error) => console.log('Admin location denied', error),
        { enableHighAccuracy: true }
      );
    }
  }, []);

  // --- SCOPE & FILTERING LOGIC ---
  const userScopeBranches = useMemo(() => {
    if (!currentUser) return null;
    if (currentUser.role === UserRole.ADMIN) return null; 
    
    let scopeIds: string[] = [];
    if (currentUser.managedBranchIds && currentUser.managedBranchIds.length > 0) {
        scopeIds = [...currentUser.managedBranchIds];
    }
    
    if (currentUser.managedRegions && currentUser.managedRegions.length > 0) {
        const regionBranchIds = branches
            .filter(b => b.region && currentUser.managedRegions?.includes(b.region))
            .map(b => b.id);
        scopeIds = [...scopeIds, ...regionBranchIds];
    }

    if (currentUser.branchId) {
        scopeIds.push(currentUser.branchId);
    }

    scopeIds = Array.from(new Set(scopeIds));
    return scopeIds.length > 0 ? scopeIds : null; 
  }, [currentUser, branches]);

  const editingDriverLastTask = useMemo(() => {
      if (!editingLocDriver) return null;
      return requests
        .filter(r => r.driverId === editingLocDriver.id && (r.status === RequestStatus.COMPLETED || r.status === RequestStatus.DELIVERED))
        .sort((a, b) => (Math.max(b.deliveredAt || 0, b.updatedAt || 0)) - (Math.max(a.deliveredAt || 0, a.updatedAt || 0)))[0];
  }, [editingLocDriver, requests]);

  const editingDriverLastBranch = useMemo(() => {
      if (!editingDriverLastTask) return null;
      return branches.find(b => b.id === editingDriverLastTask.requesterBranchId);
  }, [editingDriverLastTask, branches]);

  // --- Advanced Routing Utilities ---
  
  const getTrafficMultiplier = () => {
    const now = new Date();
    const hour = now.getHours();
    const day = now.getDay(); 

    if (day === 5) return 1.1; 

    if (hour >= 8 && hour < 10) return 2.2; 
    if (hour >= 14 && hour < 18) return 2.5; 
    
    if (hour >= 22 || hour < 6) return 0.8; 
    
    return 1.3; 
  };

  const calculateTravelTime = (distanceKm: number) => {
    const avgSpeedKmh = 35; 
    const trafficMult = getTrafficMultiplier();
    const timeMinutes = (distanceKm / avgSpeedKmh) * 60 * trafficMult;
    return Math.round(timeMinutes + 2);
  };

  const getDistanceKm = (loc1: {lat: number, lng: number}, loc2: {lat: number, lng: number}) => {
    if (!loc1 || !loc2) return 9999;
    const R = 6371; 
    const dLat = (loc2.lat - loc1.lat) * (Math.PI / 180);
    const dLon = (loc2.lng - loc1.lng) * (Math.PI / 180);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(loc1.lat * (Math.PI / 180)) * Math.cos(loc2.lat * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const getDriverCurrentPos = (d: User) => {
      if (d.lastLocation && (Date.now() - d.lastLocation.timestamp < 30 * 60000)) {
          return { loc: { lat: d.lastLocation.lat, lng: d.lastLocation.lng }, isLive: true, source: 'gps', timestamp: d.lastLocation.timestamp };
      }
      
      const lastTask = requests
        .filter(r => r.driverId === d.id && (r.status === RequestStatus.COMPLETED || r.status === RequestStatus.DELIVERED))
        .sort((a, b) => (Math.max(b.deliveredAt || 0, b.updatedAt || 0)) - (Math.max(a.deliveredAt || 0, a.updatedAt || 0)))[0];

      if (lastTask) {
         const lastBranch = branches.find(b => b.id === lastTask.requesterBranchId);
         if (lastBranch) {
             return { loc: lastBranch.location, isLive: false, source: 'last_task', name: `آخر وصول: ${lastBranch.name}`, timestamp: lastTask.deliveredAt || Date.now() };
         }
      }

      if (d.startLocation) {
          return { loc: { lat: d.startLocation.lat, lng: d.startLocation.lng }, isLive: false, source: 'manual', name: d.startLocation.name, timestamp: Date.now() };
      }
      
      return { loc: { lat: 31.2001, lng: 29.9187 }, isLive: false, source: 'default', name: 'غير محدد', timestamp: Date.now() };
  };

  // --- Driver History Calculation ---
  const driverHistory = useMemo(() => {
    if (!historyModalDriver) return [];
    
    // Filter completed requests for this driver that have timestamp data
    const completed = requests.filter(r => 
        r.driverId === historyModalDriver.id && 
        (r.status === RequestStatus.COMPLETED || r.status === RequestStatus.DELIVERED) &&
        r.pickedUpAt
    );

    // Group by Date (YYYY-MM-DD)
    const groups: Record<string, TransferRequest[]> = {};
    completed.forEach(r => {
        const d = new Date(r.pickedUpAt!);
        const dateKey = d.toISOString().split('T')[0]; 
        if (!groups[dateKey]) groups[dateKey] = [];
        groups[dateKey].push(r);
    });

    return Object.entries(groups).map(([date, reqs]) => {
        // Build sequence of stops to calculate distance
        const stops: {time: number, loc: {lat: number, lng: number}}[] = [];
        
        reqs.forEach(r => {
            const tBranch = branches.find(b => b.id === r.targetBranchId);
            const rBranch = branches.find(b => b.id === r.requesterBranchId);
            
            if (r.pickedUpAt && tBranch) stops.push({ time: r.pickedUpAt, loc: tBranch.location });
            if (r.deliveredAt && rBranch) stops.push({ time: r.deliveredAt, loc: rBranch.location });
        });

        stops.sort((a, b) => a.time - b.time);

        let dist = 0;
        for (let i = 1; i < stops.length; i++) {
            dist += getDistanceKm(stops[i-1].loc, stops[i].loc);
        }

        return { date, count: reqs.length, distance: dist };
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [historyModalDriver, requests, branches]);

  const readyRequests = useMemo(() => {
      let filtered = requests.filter(r => r.status === RequestStatus.DISTRIBUTION);
      if (userScopeBranches) {
          filtered = filtered.filter(r => 
              userScopeBranches.includes(r.targetBranchId) || 
              userScopeBranches.includes(r.requesterBranchId) 
          );
      }
      return filtered;
  }, [requests, userScopeBranches]);

  const drivers = users.filter(u => u.role === UserRole.DELIVERY);
  const availableDrivers = useMemo(() => drivers.filter(d => d.isAvailable !== false), [drivers]);

  const historicalRoute = useMemo(() => {
    if (!archiveDriverId || !archiveDate) return null;
    const selectedDateStart = new Date(archiveDate).setHours(0, 0, 0, 0);
    const selectedDateEnd = new Date(archiveDate).setHours(23, 59, 59, 999);
    const driverRequests = requests.filter(r => r.driverId === archiveDriverId && (r.status === RequestStatus.DELIVERED || r.status === RequestStatus.COMPLETED) && (r.pickedUpAt && r.pickedUpAt >= selectedDateStart && r.pickedUpAt <= selectedDateEnd));
    let events: any[] = [];
    driverRequests.forEach(req => {
        if (req.pickedUpAt) events.push({ time: req.pickedUpAt, type: 'PICKUP', branchId: req.targetBranchId, requestId: req.id, issueNumber: req.issueNumber || '-' });
        if (req.deliveredAt) events.push({ time: req.deliveredAt, type: 'DELIVER', branchId: req.requesterBranchId, requestId: req.id, issueNumber: req.issueNumber || '-' });
    });
    events.sort((a, b) => a.time - b.time);
    const stops = events.map(evt => ({ ...evt, branchName: branches.find(b => b.id === evt.branchId)?.name || 'Unknown', location: branches.find(b => b.id === evt.branchId)?.location || { lat: 0, lng: 0 } }));
    let totalDistance = 0;
    for (let i = 1; i < stops.length; i++) totalDistance += getDistanceKm(stops[i-1].location, stops[i].location);
    return { stops, totalDistance, totalRequests: driverRequests.length };
  }, [archiveDriverId, archiveDate, requests, branches]);

  const requestBatches = useMemo(() => {
    const batches: Record<string, any> = {};
    readyRequests.forEach(req => {
      const key = `${req.targetBranchId}_${req.issueNumber || 'NO_NUM'}`;
      if (!batches[key]) {
        batches[key] = { id: key, issueNumber: req.issueNumber || 'بدون رقم', targetBranchId: req.targetBranchId, requests: [], hasFridge: false, hasControlled: false };
      }
      batches[key].requests.push(req);
      const prod = products.find(p => p.code === req.productCode);
      if (prod?.isFridge) batches[key].hasFridge = true;
      if (prod?.isControlled) batches[key].hasControlled = true;
    });
    return Object.values(batches);
  }, [readyRequests, products]);

  // Filtered Batches based on Search
  const filteredBatches = useMemo(() => {
      return requestBatches.filter(batch => 
          batch.issueNumber.toLowerCase().includes(batchSearchTerm.toLowerCase())
      );
  }, [requestBatches, batchSearchTerm]);

  // --- Advanced Routing Optimization Engine ---
  const activeRoutes: DriverRoute[] = useMemo(() => {
    return drivers.map((driver, index): DriverRoute => {
      const myRequests = requests.filter(r => r.driverId === driver.id && (r.status === RequestStatus.ASSIGNED || r.status === RequestStatus.PICKED_UP));
      let stops: RoutePoint[] = [];
      const currentPosData = getDriverCurrentPos(driver);
      const startLoc = currentPosData.loc;
      
      let startLocationName = currentPosData.name || 'موقع غير محدد';
      if (currentPosData.isLive) {
          const nearestBranch = branches.find(b => getDistanceKm(b.location, startLoc) < 0.3);
          if (nearestBranch) {
              startLocationName = `حالياً في: ${nearestBranch.name}`;
          } else {
              startLocationName = 'موقع ميداني (GPS)';
          }
      } 

      // 1. Build initial list (UNGROUPED to support Task ID)
      myRequests.forEach(req => {
        const prod = products.find(p => p.code === req.productCode);
        const item = { name: prod?.name || 'صنف', quantity: req.issuedQuantity || req.quantity };
        
        if (req.status === RequestStatus.ASSIGNED) {
          const branch = branches.find(b => b.id === req.targetBranchId);
          if (branch) {
            stops.push({ 
                id: `${req.id}_p`, 
                taskId: req.id, 
                type: 'PICKUP', 
                locationName: branch.name, 
                location: branch.location, 
                orderId: req.issueNumber || req.id.slice(-4), 
                status: 'pending', 
                estimatedArrival: '', 
                estimatedDeparture: '', 
                waitTime: 7, 
                items: [item] 
            });
          }
        } else if (req.status === RequestStatus.PICKED_UP) {
          const branch = branches.find(b => b.id === req.requesterBranchId);
          if (branch) {
             stops.push({ 
                 id: `${req.id}_d`, 
                 taskId: req.id, 
                 type: 'DELIVER', 
                 locationName: branch.name, 
                 location: branch.location, 
                 orderId: req.issueNumber || req.id.slice(-4), 
                 status: 'pending', 
                 estimatedArrival: '', 
                 estimatedDeparture: '', 
                 waitTime: 7, 
                 items: [item] 
             });
          }
        }
      });

      // 2. Optimized Routing: Nearest Neighbor with Dependency Check (Single Direction Flow)
      let optimizedStops: RoutePoint[] = [];
      let unvisited = [...stops];
      let currentLocation = startLoc;

      while (unvisited.length > 0) {
          // Find candidates whose dependencies are met
          const candidates = unvisited.filter(stop => {
              // If it's a PICKUP, it's always ready to be visited
              if (stop.type === 'PICKUP') return true;

              // If it's a DELIVER, we must ensure its associated PICKUP is already in the optimized route
              // OR the task status implies pickup is already done (status === 'PICKED_UP')
              const associatedPickup = stops.find(s => s.taskId === stop.taskId && s.type === 'PICKUP');

              // If there is an associated pickup in the original list, it MUST be in optimizedStops already
              if (associatedPickup) {
                  const isPickupScheduled = optimizedStops.some(s => s.id === associatedPickup.id);
                  return isPickupScheduled;
              }

              // If no associated pickup found (already picked up previously), delivery is valid
              return true;
          });

          if (candidates.length === 0) {
              // Failsafe: If circular dependency or logic error, just append remaining by distance to allow manual fix
              const remaining = unvisited.sort((a,b) => getDistanceKm(currentLocation, a.location) - getDistanceKm(currentLocation, b.location));
              optimizedStops.push(...remaining);
              break;
          }

          // Greedy Nearest Neighbor
          // Sort candidates by distance from CURRENT pointer
          candidates.sort((a, b) => getDistanceKm(currentLocation, a.location) - getDistanceKm(currentLocation, b.location));
          
          // Pick closest
          const nextStop = candidates[0];

          optimizedStops.push(nextStop);
          currentLocation = nextStop.location;

          // Remove from unvisited
          unvisited = unvisited.filter(u => u.id !== nextStop.id);
      }

      // 4. Calculate Timings
      let totalTime = 0;
      let currentTime = new Date();
      let lastLoc = startLoc; 
      let lastLocationName = '';

      optimizedStops = optimizedStops.map(next => {
          const distFromPrev = getDistanceKm(lastLoc, next.location);
          const travelTime = calculateTravelTime(distFromPrev);
          totalTime += travelTime;
          const arrival = new Date(currentTime.getTime() + totalTime * 60000);
          
          // Apply fixed 7 min wait time ONLY for the first stop at a location sequence.
          const isSameLocation = next.locationName === lastLocationName;
          const effectiveWaitTime = isSameLocation ? 0 : 7;

          totalTime += effectiveWaitTime; 
          lastLoc = next.location;
          lastLocationName = next.locationName;
          
          return {
              ...next,
              estimatedArrival: arrival.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
              distanceFromPrev: distFromPrev,
              travelTimeFromPrev: travelTime,
              waitTime: effectiveWaitTime // Store effective wait time to avoid double counting in grouping
          };
      });

      return {
        driverId: driver.id,
        driverName: driver.name,
        startLocationName: startLocationName,
        color: ['#f97316', '#3b82f6', '#10b981', '#a855f7', '#ec4899', '#facc15'][index % 6],
        stops: optimizedStops,
        totalDistanceKm: optimizedStops.reduce((acc, s) => acc + (s.distanceFromPrev || 0), 0),
        status: optimizedStops.length > 8 ? 'overloaded' : 'ok'
      };
    }).filter(route => {
        if (route.stops.length === 0) return false;
        if (!userScopeBranches) return true; 
        const driverActiveTasks = requests.filter(r => 
            r.driverId === route.driverId && 
            (r.status === RequestStatus.ASSIGNED || r.status === RequestStatus.PICKED_UP)
        );
        return driverActiveTasks.some(t => 
            userScopeBranches.includes(t.targetBranchId) || 
            userScopeBranches.includes(t.requesterBranchId)
        );
    });
  }, [drivers, requests, branches, products, userScopeBranches]);

  // --- Dynamic Driver Assignment Algorithm (Smart Distribute) ---
  const handleSmartDistribute = async () => {
    if (requestBatches.length === 0) { addNotification("لا توجد شحنات جاهزة للتوزيع حالياً", "info"); return; }
    if (availableDrivers.length === 0) { addNotification("لا يوجد مناديب متاحين للعمل حالياً", "error"); return; }
    
    setIsDistributing(true);
    let assignedCount = 0;
    
    const sortedBatches = [...requestBatches].sort((a, b) => {
        const scoreA = (a.hasControlled ? 2 : 0) + (a.hasFridge ? 1 : 0);
        const scoreB = (b.hasControlled ? 2 : 0) + (b.hasFridge ? 1 : 0);
        return scoreB - scoreA;
    });

    for (const batch of sortedBatches) {
        const fromB = branches.find(b => b.id === batch.targetBranchId);
        if (!fromB) continue;

        // Collect Delivery Destinations for this batch
        const deliveryBranchIds = Array.from(new Set(batch.requests.map((r: TransferRequest) => r.requesterBranchId)));

        const driverScores = availableDrivers.map(d => {
            const currentRoute = activeRoutes.find(r => r.driverId === d.id);
            const posData = getDriverCurrentPos(d);
            
            let referenceLoc = posData.loc;
            let totalDistSoFar = 0;

            if (currentRoute && currentRoute.stops.length > 0) {
                referenceLoc = currentRoute.stops[currentRoute.stops.length - 1].location;
                totalDistSoFar = getDistanceKm(posData.loc, referenceLoc);
            }

            // Dist from last stop to Pickup
            const distToPickup = getDistanceKm(referenceLoc, fromB.location);
            
            // 1. One Way Flow Penalty:
            // If the delivery is closer to Start than the Pickup, it's a backwards trip.
            const distFromStartToPickup = getDistanceKm(posData.loc, fromB.location);
            let backwardPenalty = 0;
            
            // Heuristic: If Delivery is significantly closer to start than Pickup, it's backward flow.
            deliveryBranchIds.forEach((dbId: any) => {
                const db = branches.find(b => b.id === dbId);
                if (db) {
                    const distStartToDel = getDistanceKm(posData.loc, db.location);
                    if (distStartToDel < distFromStartToPickup * 0.7) { 
                        backwardPenalty += 30;
                    }
                }
            });

            // 2. Synergy Bonus (Is driver already going there?)
            let synergyBonus = 0;
            if (currentRoute) {
                // Check if driver visits Pickup Branch
                if (currentRoute.stops.some(s => s.locationName === fromB.name)) {
                    synergyBonus += 40; // Huge bonus for being at same location
                }
                // Check if driver visits Delivery Branches
                deliveryBranchIds.forEach((dbId: any) => {
                    const dbName = branches.find(b => b.id === dbId)?.name;
                    if (currentRoute.stops.some(s => s.locationName === dbName)) {
                        synergyBonus += 20; 
                    }
                });
            }

            // 3. Strict Visited Penalty (Prevent Zig-Zag)
            // If the driver has already visited this branch in their current route sequence AND moved away, penalize heavily.
            let visitedPenalty = 0;
            if (currentRoute) {
                const visitedIndices = currentRoute.stops
                    .map((s, i) => s.locationName === fromB.name ? i : -1)
                    .filter(i => i !== -1);
                
                if (visitedIndices.length > 0) {
                    const lastVisitIndex = Math.max(...visitedIndices);
                    // If the last visit wasn't the very last stop, we are effectively returning to a previous location
                    if (lastVisitIndex < currentRoute.stops.length - 1) {
                        visitedPenalty = 500; // Massive penalty
                    }
                }
            }

            const timeToReach = calculateTravelTime(distToPickup);
            const currentLoad = currentRoute?.stops.length || 0;
            const loadPenalty = currentLoad * 5; 
            
            // Total Score (Lower is better)
            const totalScore = timeToReach + loadPenalty + backwardPenalty + visitedPenalty - synergyBonus;
            
            return { driver: d, score: totalScore };
        }).sort((a, b) => a.score - b.score);
        
        if (driverScores.length > 0) {
            const bestDriver = driverScores[0].driver;
            batch.requests.forEach((req: TransferRequest) => assignDriver(req.id, bestDriver.id));
            assignedCount++;
        }
    }
    setIsDistributing(false);
    if (assignedCount > 0) addNotification(`تم توزيع ${assignedCount} شحنة بنظام المسار الموجه (Single-Direction Flow)`, "success");
  };

  useEffect(() => {
    const timer = setInterval(() => {
        if (distMode === 'AUTO') {
            const diff = nextAutoRun - Date.now();
            if (diff <= 0) {
                handleSmartDistribute();
                setNextAutoRun(Date.now() + 60 * 60 * 1000);
            } else {
                const mins = Math.floor(diff / 60000);
                const secs = Math.floor((diff % 60000) / 1000);
                setTimeLeft(`${mins}:${secs.toString().padStart(2, '0')}`);
            }
        }
    }, 1000);
    return () => clearInterval(timer);
  }, [distMode, nextAutoRun, requestBatches]);

  const toggleDriverAvailability = (driver: User) => {
    const newState = driver.isAvailable === false;
    updateUser(driver.id, { isAvailable: newState });
  };

  const startEditStartLocation = (d: User) => {
    setEditingLocDriver(d);
    setLocForm({ name: d.startLocation?.name || '', lat: d.startLocation?.lat || 31.2001, lng: d.startLocation?.lng || 29.9187 });
  };

  const handleSaveStartLocation = () => {
    if (editingLocDriver && locForm.name) {
        updateUser(editingLocDriver.id, { startLocation: { name: locForm.name, lat: locForm.lat, lng: locForm.lng } });
        setEditingLocDriver(null);
    }
  };

  // --- PLAYBACK LOGIC ---
  const togglePlay = () => {
      setIsPlaying(!isPlaying);
  };

  useEffect(() => {
      if (isPlaying) {
          const step = () => {
              setPlaybackProgress(prev => {
                  const next = prev + (0.5 * playbackSpeed); // Increment progress
                  if (next >= 100) {
                      setIsPlaying(false);
                      return 100;
                  }
                  return next;
              });
              animationRef.current = requestAnimationFrame(step);
          };
          animationRef.current = requestAnimationFrame(step);
      } else if (animationRef.current) {
          cancelAnimationFrame(animationRef.current);
      }
      return () => {
          if (animationRef.current) cancelAnimationFrame(animationRef.current);
      };
  }, [isPlaying, playbackSpeed]);

  useEffect(() => {
    if (viewMode === 'MAP' && mapContainerRef.current) {
        const timer = setTimeout(() => {
            if (!mapContainerRef.current) return;
            if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
            const map = L.map(mapContainerRef.current, { zoomControl: false }).setView([31.215, 29.95], 12);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
            L.control.zoom({ position: 'bottomleft' }).addTo(map);
            const lg = L.layerGroup().addTo(map);
            layerGroupRef.current = lg;
            mapRef.current = map;
            setMapReady(true);
            setTimeout(() => map.invalidateSize(), 100);
        }, 100);
        return () => {
            clearTimeout(timer);
            setMapReady(false);
            if (mapRef.current) {
                if (layerGroupRef.current) layerGroupRef.current.clearLayers();
                mapRef.current.remove();
                mapRef.current = null;
            }
        };
    }
  }, [viewMode]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !layerGroupRef.current || !mapRef.current.getContainer()) return;
    const lg = layerGroupRef.current;
    lg.clearLayers();
    const bounds = L.latLngBounds([]);
    let hasPoints = false;

    if (adminLocation) {
      const adminIcon = L.divIcon({
        className: 'custom-admin',
        html: `<div class="w-8 h-8 rounded-full bg-slate-900 border-4 border-white shadow-xl flex items-center justify-center animate-pulse"><div class="w-2 h-2 bg-white rounded-full"></div></div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });
      L.marker([adminLocation.lat, adminLocation.lng], { icon: adminIcon })
       .bindTooltip("موقعك الحالي (الإدارة)", { direction: 'top', offset: [0, -10] })
       .addTo(lg);
      bounds.extend([adminLocation.lat, adminLocation.lng]);
      hasPoints = true;
    }

    drivers.forEach(d => {
        const activeRoute = activeRoutes.find(r => r.driverId === d.id);
        
        if (userScopeBranches) {
            const isAssignedToScope = d.managedBranchIds?.some(bid => userScopeBranches.includes(bid)) || 
                                      d.managedRegions?.some(r => branches.some(b => b.region === r && userScopeBranches.includes(b.id)));
            if (!activeRoute && !isAssignedToScope) return;
        }

        const posData = getDriverCurrentPos(d);
        const isAvailable = d.isAvailable !== false;
        const load = activeRoute?.stops.length || 0;
        const isIdle = !load || !isAvailable;
        const minsAgo = Math.round((Date.now() - (posData.timestamp || 0)) / 60000);

        const iconHtml = `
            <div class="flex flex-col items-center group">
                <div class="relative transition-all duration-300 ${isAvailable ? 'scale-100' : 'scale-90 opacity-60 grayscale'}">
                    ${!isIdle ? `<div class="absolute inset-0 rounded-full animate-ping opacity-20" style="background-color: ${activeRoute?.color || '#f97316'}"></div>` : ''}
                    <div class="w-12 h-12 rounded-full bg-white border-2 ${isAvailable ? (load > 0 ? 'border-orange-500 shadow-orange-100' : 'border-green-500 shadow-green-100') : 'border-slate-400'} flex items-center justify-center shadow-2xl relative z-10">
                        <span class="text-xl">${isAvailable ? (load > 0 ? '🚚' : '🛵') : '💤'}</span>
                        <div class="absolute -top-1 -right-1 w-4 h-4 rounded-full ${isAvailable ? (load > 0 ? 'bg-orange-500' : 'bg-green-500') : 'bg-slate-400'} border-2 border-white"></div>
                        ${posData.isLive 
                            ? `<div class="absolute -bottom-1 -left-1 bg-blue-600 text-white p-1 rounded-full border border-white shadow-sm flex items-center justify-center" title="موقع حي (GPS)"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="2" y2="5"/><line x1="12" x2="12" y1="19" y2="22"/><line x1="2" x2="5" y1="12" y2="12"/><line x1="19" x2="22" y1="12" y2="12"/><circle cx="12" cy="12" r="7"/></svg></div>` 
                            : `<div class="absolute -bottom-1 -left-1 bg-slate-500 text-white p-1 rounded-full border border-white shadow-sm flex items-center justify-center" title="موقع تقديري (آخر مهمة)"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div>`
                        }
                    </div>
                </div>
                <div class="bg-slate-900 text-white text-[10px] px-2 py-0.5 rounded-lg mt-2 font-black whitespace-nowrap shadow-lg border border-slate-700">
                    ${d.name.split(' ')[0]}
                </div>
            </div>
        `;

        const marker = L.marker([posData.loc.lat, posData.loc.lng], { 
            icon: L.divIcon({ className: 'custom-driver', html: iconHtml, iconSize: [50, 65], iconAnchor: [25, 60] }) 
        })
        .bindPopup(`
            <div class="text-right font-sans min-w-[180px] p-1">
                <div class="flex items-center gap-2 border-b border-slate-100 pb-2 mb-2">
                    <div class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-black">👤</div>
                    <div>
                        <p class="font-black text-slate-900 text-sm leading-none">${d.name}</p>
                        <p class="text-[9px] text-slate-400 font-bold uppercase mt-1">المندوب</p>
                    </div>
                </div>
                <div class="space-y-1.5">
                    <div class="flex justify-between text-[11px] font-bold">
                        <span class="text-slate-500">الحالة:</span>
                        <span class="${isAvailable ? 'text-green-600' : 'text-slate-400'}">${isAvailable ? (load > 0 ? 'قيد التوصيل' : 'متاح') : 'غير متصل'}</span>
                    </div>
                    <div class="flex justify-between text-[11px] font-bold bg-slate-50 p-1 rounded">
                        <span class="text-slate-500">آخر تحديث:</span>
                        <span class="${minsAgo < 5 ? 'text-green-600' : 'text-red-500'}">منذ ${minsAgo} دقيقة</span>
                    </div>
                    ${load > 0 ? `<div class="text-[10px] font-bold text-orange-600 border-t pt-1 mt-1">المهمة الحالية: ${activeRoute?.stops[0].locationName}</div>` : ''}
                </div>
                <button onclick="window.dispatchEvent(new CustomEvent('focusDriver', {detail: '${d.id}'}))" class="mt-2 w-full bg-slate-900 text-white py-1.5 rounded text-[10px] font-bold hover:bg-black transition flex items-center justify-center gap-1">
                   <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg> تتبع مباشر
                </button>
            </div>
        `)
        .addTo(lg);
        
        bounds.extend([posData.loc.lat, posData.loc.lng]);
        hasPoints = true;

        if (activeRoute && activeRoute.stops.length > 0) {
            const pathCoords: L.LatLngExpression[] = [[posData.loc.lat, posData.loc.lng]];
            activeRoute.stops.forEach((stop, idx) => {
                if (stop.location && typeof stop.location.lat === 'number' && typeof stop.location.lng === 'number') {
                    pathCoords.push([stop.location.lat, stop.location.lng]);
                    const stopIcon = L.divIcon({ className: 'custom-stop', html: `<div class="w-7 h-7 rounded-full border-2 border-white shadow-xl flex items-center justify-center text-[11px] font-black text-white" style="background-color: ${activeRoute.color}">${idx + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
                    L.marker([stop.location.lat, stop.location.lng], { icon: stopIcon })
                    .bindTooltip(
                        `<div class="text-right font-sans p-2 min-w-[120px]">
                            <p class="font-black text-slate-900 text-xs mb-1">${stop.locationName}</p>
                            <div class="flex items-center gap-1 text-[11px] font-black text-orange-600 bg-orange-50 px-2 py-1 rounded-md border border-orange-100"> 
                            وصول: ${stop.estimatedArrival}
                            </div>
                        </div>`, 
                        { permanent: idx === 0, direction: 'top', className: 'route-tooltip shadow-xl border-0' }
                    )
                    .addTo(lg);
                    bounds.extend([stop.location.lat, stop.location.lng]);
                }
            });
            if (pathCoords.length > 1) {
                L.polyline(pathCoords, { color: activeRoute.color, weight: 5, opacity: 0.7, dashArray: '10, 10', lineJoin: 'round' }).addTo(lg);
            }
        }
    });

    requestBatches.forEach(batch => {
        const isAssigned = requests.some(r => r.targetBranchId === batch.targetBranchId && r.issueNumber === batch.issueNumber && r.driverId);
        if (isAssigned) return;
        const fromB = branches.find(b => b.id === batch.targetBranchId);
        if (!fromB || !fromB.location) return; 
        const isSelected = selectedBatchId === batch.id;
        const icon = L.divIcon({ className: 'custom-req', html: `<div class="relative"><div class="w-10 h-10 rounded-xl ${isSelected ? 'bg-orange-600 scale-125 ring-4 ring-orange-100' : 'bg-slate-900'} flex items-center justify-center shadow-lg border-2 border-white transition-all"><span class="text-white">${batch.hasFridge ? '❄️' : (batch.hasControlled ? '🛡️' : '📦')}</span><div class="absolute -top-2 -right-2 bg-orange-500 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center font-black border-2 border-white shadow-sm">${batch.requests.length}</div></div></div>`, iconSize: [40, 40], iconAnchor: [20, 20] });
        L.marker([fromB.location.lat, fromB.location.lng], { icon }).on('click', (e) => { L.DomEvent.stopPropagation(e); setSelectedBatchId(batch.id); }).addTo(lg);
        bounds.extend([fromB.location.lat, fromB.location.lng]);
        hasPoints = true;
    });

    if (autoFit && hasPoints && bounds.isValid()) { try { mapRef.current?.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 }); } catch (e) {} }
  }, [mapReady, drivers, requestBatches, selectedBatchId, autoFit, branches, activeRoutes, requests, adminLocation, userScopeBranches]);

  // --- Archive Map Effect with Playback ---
  useEffect(() => {
    if (viewMode === 'ARCHIVE' && archiveMapRef.current && historicalRoute && historicalRoute.stops.length > 0) {
        if (!mapRef.current) {
            const map = L.map(archiveMapRef.current, { zoomControl: false });
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
            const lg = L.layerGroup().addTo(map);
            archiveLayerGroupRef.current = lg;
            mapRef.current = map;
        }

        const lg = archiveLayerGroupRef.current;
        if (!lg) return;
        lg.clearLayers();
        
        playbackMarkerRef.current = null;
        playbackPathRef.current = null;

        const latlngs: L.LatLngExpression[] = [];
        const bounds = L.latLngBounds([]);
        
        historicalRoute.stops.forEach((stop, idx) => {
            const pos: L.LatLngExpression = [stop.location.lat, stop.location.lng];
            latlngs.push(pos);
            bounds.extend(pos);
            const color = stop.type === 'PICKUP' ? '#f97316' : '#10b981';
            const icon = L.divIcon({ className: 'archive-stop', html: `<div style="background-color:${color}; width:24px; height:24px; border-radius:50%; border:2px solid white; display:flex; align-items:center; justify-content:center; color:white; font-weight:bold; font-size:10px;">${idx + 1}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] });
            L.marker(pos, { icon }).bindPopup(`<div class="text-right"><strong>${stop.type === 'PICKUP' ? 'استلام' : 'تسليم'}</strong><br/>${stop.branchName}<br/><span class="text-gray-500">${new Date(stop.time).toLocaleTimeString('ar-EG')}</span></div>`).addTo(lg);
        });

        if (latlngs.length > 1) {
            L.polyline(latlngs, { color: '#cbd5e1', weight: 4, opacity: 0.5, dashArray: '5, 10' }).addTo(lg);
        }
        
        if (bounds.isValid()) mapRef.current.fitBounds(bounds, { padding: [50, 50] });
    }
    
    return () => {
        if (viewMode !== 'ARCHIVE' && mapRef.current) {
            mapRef.current.remove();
            mapRef.current = null;
            playbackMarkerRef.current = null;
            playbackPathRef.current = null;
        }
    }
  }, [viewMode, historicalRoute]); 

  // Effect 2: Dynamic Updates (Playback Animation)
  useEffect(() => {
      if (viewMode !== 'ARCHIVE' || !mapRef.current || !archiveLayerGroupRef.current || !historicalRoute) return;
      
      const lg = archiveLayerGroupRef.current;
      const stops = historicalRoute.stops;
      if (stops.length < 2) return;

      const latlngs = stops.map(s => L.latLng(s.location.lat, s.location.lng));
      
      const totalPoints = latlngs.length;
      const progressIndex = (playbackProgress / 100) * (totalPoints - 1);
      const currentIndex = Math.floor(progressIndex);
      const nextIndex = Math.min(currentIndex + 1, totalPoints - 1);
      const ratio = progressIndex - currentIndex;

      const p1 = latlngs[currentIndex];
      const p2 = latlngs[nextIndex];
      const currentLat = p1.lat + (p2.lat - p1.lat) * ratio;
      const currentLng = p1.lng + (p2.lng - p1.lng) * ratio;
      const currentPos = L.latLng(currentLat, currentLng);

      if (!playbackMarkerRef.current) {
          const driverIcon = L.divIcon({ 
                className: 'playback-driver', 
                html: `<div class="w-8 h-8 bg-blue-600 rounded-full border-2 border-white shadow-xl flex items-center justify-center text-lg">🚚</div>`, 
                iconSize: [32, 32], 
                iconAnchor: [16, 16] 
            });
          playbackMarkerRef.current = L.marker(currentPos, { icon: driverIcon, zIndexOffset: 1000 }).addTo(lg);
      } else {
          playbackMarkerRef.current.setLatLng(currentPos);
      }

      const visitedLatLngs = latlngs.slice(0, currentIndex + 1);
      visitedLatLngs.push(currentPos);

      if (!playbackPathRef.current) {
          playbackPathRef.current = L.polyline(visitedLatLngs, { color: '#3b82f6', weight: 4 }).addTo(lg);
      } else {
          playbackPathRef.current.setLatLngs(visitedLatLngs);
      }

  }, [playbackProgress, viewMode, historicalRoute]); 

  useEffect(() => {
      const handleFocus = (e: any) => {
          const driverId = e.detail;
          const driver = drivers.find(d => d.id === driverId);
          if (driver && mapRef.current) {
              const pos = getDriverCurrentPos(driver);
              mapRef.current.setView([pos.loc.lat, pos.loc.lng], 16, { animate: true });
              addNotification(`تم التركيز على ${driver.name}`, "info");
          }
      };
      window.addEventListener('focusDriver', handleFocus);
      return () => window.removeEventListener('focusDriver', handleFocus);
  }, [drivers, addNotification]);

  return (
    <div className="flex flex-col h-[calc(100vh-100px)] gap-4">
      <div className="bg-white p-3 rounded-xl shadow-sm border border-gray-200 flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3">
            <div className="bg-slate-900 p-2.5 rounded-xl text-white shadow-xl shadow-slate-100"><Radar size={24} className="animate-pulse" /></div>
            <div>
                <h2 className="text-xl font-black text-slate-900 leading-none">رادار أسطول TAY GROUP</h2>
                <div className="flex items-center gap-2 mt-1.5">
                    {userScopeBranches ? (
                        <div className="flex items-center gap-1.5 text-[10px] font-black text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                            <MapPinned size={10} /> نطاق المنطقة: {userScopeBranches.length} فروع
                        </div>
                    ) : (
                        <div className="flex items-center gap-1.5 text-[10px] font-black text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
                            <Layers size={10} /> عرض شامل (Global View)
                        </div>
                    )}
                    <div className={`flex items-center gap-1.5 text-[10px] font-black ${getTrafficMultiplier() > 2.0 ? 'text-red-600 bg-red-50' : 'text-green-600 bg-green-50'} px-2.5 py-0.5 rounded-full border border-current opacity-80`}><Activity size={10} /> المرور: {getTrafficMultiplier() > 2.0 ? 'مزدحم جداً' : (getTrafficMultiplier() < 1.0 ? 'انسيابي' : 'طبيعي')}</div>
                </div>
            </div>
        </div>
        <div className="flex items-center gap-2">
            <button onClick={handleSmartDistribute} disabled={isDistributing || requestBatches.length === 0} className={`px-5 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 transition-all shadow-lg active:scale-95 ${isDistributing ? 'bg-slate-100 text-slate-400' : 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-orange-100'}`}>{isDistributing ? <RefreshCw size={16} className="animate-spin" /> : <Sparkles size={16} />} توزيع ذكي (المسار الأمثل)</button>
            <div className="flex items-center gap-3 bg-slate-50 p-1.5 rounded-xl border border-slate-100">
                {distMode === 'AUTO' && <div className="flex items-center gap-2 px-3 text-orange-600 border-l border-slate-200"><Timer size={18} className="animate-pulse" /><span className="text-sm font-black font-mono">{timeLeft}</span></div>}
                <div className="flex bg-white p-1 rounded-lg border shadow-inner"><button onClick={() => setDistMode('MANUAL')} className={`px-4 py-1.5 rounded flex items-center gap-2 text-[10px] font-black transition ${distMode === 'MANUAL' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-50'}`}><ZapOff size={14} /> يدوي</button><button onClick={() => { setDistMode('AUTO'); setNextAutoRun(Date.now() + 60 * 60 * 1000); }} className={`px-4 py-1.5 rounded flex items-center gap-2 text-[10px] font-black transition ${distMode === 'AUTO' ? 'bg-orange-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-50'}`}><Zap size={14} /> تلقائي</button></div>
            </div>
        </div>
        <div className="flex bg-slate-100 p-1.5 rounded-xl border border-slate-200">
            <TabSwitchBtn active={viewMode === 'LIST'} onClick={() => setViewMode('LIST')} icon={<List size={16}/>} label="القائمة" />
            <TabSwitchBtn active={viewMode === 'MAP'} onClick={() => setViewMode('MAP')} icon={<MapIcon size={16}/>} label="الخريطة" color="bg-orange-600" />
            <TabSwitchBtn active={viewMode === 'ARCHIVE'} onClick={() => setViewMode('ARCHIVE')} icon={<History size={16}/>} label="الأرشيف" color="bg-blue-600" />
        </div>
      </div>

      {viewMode === 'ARCHIVE' ? (
        <div className="flex-1 flex flex-col gap-4 animate-fade-in bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden relative">
             <div className="p-4 border-b bg-slate-50 flex gap-4 items-center justify-between">
                <div className="flex gap-4 items-center">
                    <ArchiveSelector label="المندوب" value={archiveDriverId} onChange={setArchiveDriverId} options={drivers} />
                    <div className="flex flex-col"><label className="text-[9px] font-black text-slate-400 uppercase px-1 mb-1">تاريخ الرحلة</label><input type="date" className="bg-white border border-slate-200 p-2 rounded-lg text-black font-bold outline-none focus:ring-2 focus:ring-blue-500" value={archiveDate} onChange={e => setArchiveDate(e.target.value)} /></div>
                </div>
                {/* Playback Controls */}
                {historicalRoute && historicalRoute.stops.length > 0 && (
                    <div className="flex items-center gap-4 bg-white p-2 rounded-xl border shadow-sm">
                        <div className="flex gap-2">
                            <button onClick={() => setPlaybackProgress(Math.max(0, playbackProgress - 10))} className="p-2 hover:bg-slate-100 rounded-lg"><SkipBack size={16}/></button>
                            <button onClick={togglePlay} className={`p-2 rounded-lg text-white shadow-md ${isPlaying ? 'bg-orange-500' : 'bg-blue-600'}`}>
                                {isPlaying ? <Pause size={16}/> : <Play size={16}/>}
                            </button>
                            <button onClick={() => setPlaybackProgress(Math.min(100, playbackProgress + 10))} className="p-2 hover:bg-slate-100 rounded-lg"><SkipForward size={16}/></button>
                        </div>
                        <div className="flex flex-col w-48">
                            <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                                <span>Timeline</span>
                                <span>{Math.round(playbackProgress)}%</span>
                            </div>
                            <input 
                                type="range" 
                                min="0" 
                                max="100" 
                                step="0.1"
                                value={playbackProgress} 
                                onChange={(e) => { setIsPlaying(false); setPlaybackProgress(parseFloat(e.target.value)); }}
                                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                            />
                        </div>
                        <select 
                            className="bg-slate-50 border rounded-lg text-xs font-bold p-1"
                            value={playbackSpeed}
                            onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
                        >
                            <option value="0.5">0.5x</option>
                            <option value="1">1x</option>
                            <option value="2">2x</option>
                            <option value="5">5x</option>
                        </select>
                    </div>
                )}
             </div>
             {!archiveDriverId ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400"><PlayCircle size={48} className="mb-2 opacity-50"/><p className="font-bold">يرجى تحديد المندوب والتاريخ</p></div>
             ) : !historicalRoute || historicalRoute.stops.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400"><AlertCircle size={48} className="mb-2 text-orange-400"/><p className="font-bold">لا توجد رحلات مسجلة لهذا اليوم</p></div>
             ) : (
                <div className="flex-1 flex overflow-hidden">
                    <div className="w-80 border-l border-slate-100 flex flex-col bg-slate-50/50">
                        <div className="p-4 border-b border-slate-200"><h4 className="font-black text-sm text-slate-900 mb-2">ملخص الرحلة التاريخية</h4><div className="flex justify-between text-black font-mono font-bold text-slate-600"><span>{historicalRoute.totalDistance.toFixed(1)} km</span><span>{historicalRoute.totalRequests} Ops</span></div></div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                            {historicalRoute.stops.map((stop, idx) => (
                                <div key={idx} className={`relative flex items-start gap-3 transition-opacity ${playbackProgress / 100 * (historicalRoute.stops.length - 1) >= idx ? 'opacity-100' : 'opacity-40'}`}>
                                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${stop.type === 'PICKUP' ? 'bg-orange-500' : 'bg-green-500'}`}></div>
                                    <div><p className="text-[10px] font-black text-slate-400">{new Date(stop.time).toLocaleTimeString('ar-EG')}</p><p className="text-black font-bold text-slate-800">{stop.branchName}</p><span className={`text-[9px] px-1.5 rounded text-white ${stop.type === 'PICKUP' ? 'bg-orange-500' : 'bg-green-600'}`}>{stop.type === 'PICKUP' ? 'استلام' : 'تسليم'}</span></div>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="flex-1 relative bg-slate-100"><div ref={archiveMapRef} className="w-full h-full"></div></div>
                </div>
             )}
        </div>
      ) : (
      <div className="flex-1 flex gap-4 overflow-hidden relative">
        <div className={`flex flex-col gap-4 transition-all duration-300 ${viewMode === 'MAP' ? 'w-80' : 'flex-1'}`}>
            {viewMode === 'LIST' && <div className="flex gap-2"><TabBtn active={listTab === 'PENDING'} onClick={() => setListTab('PENDING')} icon={<Package size={16}/>} label={`شحنات مجمعة (${requestBatches.length})`} /><TabBtn active={listTab === 'ACTIVE_ROUTES'} onClick={() => setListTab('ACTIVE_ROUTES')} icon={<TableProperties size={16}/>} label="جداول التشغيل" /><TabBtn active={listTab === 'DRIVERS'} onClick={() => setListTab('DRIVERS')} icon={<Users size={16}/>} label="إدارة المناديب" /></div>}
            <div className="flex-1 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden flex flex-col">
                {viewMode === 'MAP' ? (
                    <div className="flex-1 flex flex-col overflow-hidden">
                        <div className="p-4 bg-slate-900 border-b border-slate-800 flex justify-between items-center"><span className="font-black text-white uppercase tracking-tighter text-xs">إذونات معلقة للنقل ({requestBatches.length})</span>{selectedBatchId && <button onClick={() => setSelectedBatchId(null)} className="text-white/50 hover:text-white p-1 rounded transition-colors"><X size={14}/></button>}</div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-2 custom-scrollbar bg-slate-50/50">
                            {requestBatches.length === 0 ? <div className="p-10 text-center text-slate-400 font-bold text-xs italic">لا توجد شحنات في انتظار التوزيع</div> : 
                                requestBatches.map(batch => {
                                    const fromB = branches.find(b => b.id === batch.targetBranchId);
                                    const isSelected = selectedBatchId === batch.id;
                                    return (
                                        <div key={batch.id} onClick={() => setSelectedBatchId(batch.id)} className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${isSelected ? 'border-orange-500 bg-white shadow-xl scale-[1.02] z-10' : 'border-slate-100 hover:border-slate-200 bg-white shadow-sm'}`}>
                                            <div className="flex justify-between items-start mb-2"><div className="flex items-center gap-3"><div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-lg ${batch.hasFridge ? 'bg-blue-500' : (batch.hasControlled ? 'bg-indigo-600' : 'bg-slate-800')}`}>{batch.hasFridge ? <Snowflake size={20}/> : (batch.hasControlled ? <ShieldCheck size={20}/> : <Package size={20} />)}</div><div><span className="font-black text-slate-900 block text-xs">إذن: {batch.issueNumber}</span><span className="text-[10px] text-slate-400 font-black flex items-center gap-1 mt-0.5"><MapPin size={10}/> {fromB?.name}</span></div></div><span className={`px-2.5 py-1 rounded-lg text-[9px] font-black border ${batch.hasControlled ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{batch.requests.length} صنف</span></div>
                                            {isSelected && distMode === 'MANUAL' && (
                                                <div className="mt-4 pt-4 border-t border-slate-100 animate-fade-in space-y-2">
                                                    <span className="text-[10px] font-black text-slate-400 uppercase block mb-1 text-center">أفضل المتاح (الأقرب للفرع المصدر):</span>
                                                    {availableDrivers
                                                        .map(d => {
                                                            const posData = getDriverCurrentPos(d);
                                                            const route = activeRoutes.find(r => r.driverId === d.id);
                                                            const referenceLoc = (route && route.stops.length > 0) ? route.stops[route.stops.length - 1].location : posData.loc;
                                                            const distToPickup = getDistanceKm(referenceLoc, fromB!.location);
                                                            const travelTime = calculateTravelTime(distToPickup);
                                                            const currentLoad = route?.stops.length || 0;
                                                            
                                                            return { driver: d, dist: distToPickup, time: travelTime, load: currentLoad, isLive: posData.isLive };
                                                        })
                                                        .sort((a,b) => a.dist - b.dist)
                                                        .slice(0, 5)
                                                        .map(({ driver, dist, time, load, isLive }) => (
                                                            <button key={driver.id} onClick={(e) => { e.stopPropagation(); batch.requests.forEach((r: TransferRequest) => assignDriver(r.id, driver.id)); setSelectedBatchId(null); }} className="w-full text-right p-3 rounded-xl bg-slate-50 border border-slate-200 hover:bg-orange-600 hover:text-white transition-all text-xs font-bold flex justify-between items-center group shadow-sm">
                                                                <span className="flex items-center gap-2">
                                                                    {isLive ? <LocateFixed size={12} className="text-blue-500 group-hover:text-white"/> : <MapPinned size={12} className="text-slate-400 group-hover:text-white"/>}
                                                                    {driver.name} 
                                                                    {load > 0 && <span className="text-[9px] bg-white/20 px-1.5 py-0.5 rounded-md mx-1">({load} مهام)</span>}
                                                                </span>
                                                                <div className="flex flex-col items-end">
                                                                    <span className="font-mono text-[10px] opacity-70 group-hover:opacity-100">يبعد {dist.toFixed(1)} كم</span>
                                                                    <span className="font-mono text-[9px] opacity-50">~{time} د</span>
                                                                </div>
                                                            </button>
                                                        ))
                                                    }
                                                </div>
                                            )}
                                        </div>
                                    )
                                })
                            }
                        </div>
                    </div>
                ) : (
                    <div className="flex-1 overflow-hidden flex flex-col">
                        {listTab === 'PENDING' && (
                            <>
                            <div className="p-3 border-b border-slate-100 bg-white sticky top-0 z-20">
                                <div className="relative">
                                    <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                                    <input
                                        type="text"
                                        placeholder="بحث برقم الإذن..."
                                        value={batchSearchTerm}
                                        onChange={(e) => setBatchSearchTerm(e.target.value)}
                                        className="w-full pr-10 pl-4 py-2 border border-slate-200 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-orange-500 text-slate-700 placeholder-slate-400 bg-slate-50 focus:bg-white transition-all"
                                    />
                                </div>
                            </div>
                            <div className="flex-1 overflow-y-auto custom-scrollbar">
                                <table className="w-full text-right text-sm">
                                    <thead className="bg-slate-50 text-slate-600 font-bold border-b sticky top-0 z-10 shadow-sm">
                                        <tr>
                                            <th className="p-4 bg-slate-50">رقم الإذن</th>
                                            <th className="p-4 bg-slate-50">المصدر (من)</th>
                                            <th className="p-4 bg-slate-50">المستلم (إلى)</th>
                                            <th className="p-4 bg-slate-50">الأصناف</th>
                                            <th className="p-4 bg-slate-50">التعيين المجمع</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredBatches.map(batch => { 
                                            const fromB = branches.find(b => b.id === batch.targetBranchId); 
                                            // Calculate Destinations
                                            const destinationNames = Array.from(new Set(batch.requests.map((r: any) => r.requesterBranchId)))
                                                .map((id: any) => branches.find(b => b.id === id)?.name || 'غير معروف')
                                                .join('، ');

                                            return (
                                                <tr key={batch.id} className="hover:bg-orange-50/50">
                                                    <td className="p-4 font-black text-slate-900">{batch.issueNumber}</td>
                                                    <td className="p-4 text-slate-600 font-bold">{fromB?.name}</td>
                                                    <td className="p-4 text-slate-600 font-bold text-xs">{destinationNames}</td>
                                                    <td className="p-4">
                                                        <div className="text-[10px] text-slate-500 font-bold flex items-center gap-2">
                                                            {batch.requests.length} أصناف 
                                                            {batch.hasFridge && <Snowflake size={12} className="text-blue-500"/>} 
                                                            {batch.hasControlled && <ShieldCheck size={12} className="text-indigo-600"/>}
                                                        </div>
                                                    </td>
                                                    <td className="p-4">
                                                        <select className="w-full p-2 border rounded-lg text-black font-bold outline-none bg-white text-xs" onChange={(e) => batch.requests.forEach((r: TransferRequest) => assignDriver(r.id, e.target.value))} defaultValue="">
                                                            <option value="" disabled>اختر مندوب...</option>
                                                            {availableDrivers.map(d => <option key={d.id} value={d.id}>{d.name} ({activeRoutes.find(r => r.driverId === d.id)?.stops.length || 0})</option>)}
                                                        </select>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                        {filteredBatches.length === 0 && (
                                            <tr>
                                                <td colSpan={5} className="p-8 text-center text-slate-400 font-bold italic">لا توجد شحنات مطابقة للبحث</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            </>
                        )}
                        {listTab === 'DRIVERS' && (
                             <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 overflow-y-auto h-full bg-slate-50/50 custom-scrollbar">
                                {drivers.map(d => {
                                    const route = activeRoutes.find(r => r.driverId === d.id);
                                    if (userScopeBranches) {
                                        const isAssignedToRegion = d.managedBranchIds?.some(bid => userScopeBranches.includes(bid)) || 
                                                                   d.managedRegions?.some(r => branches.some(b => b.region === r && userScopeBranches.includes(b.id)));
                                        if (!route && !isAssignedToRegion) return null;
                                    }
                                    
                                    const load = route?.stops.length || 0;
                                    const posData = getDriverCurrentPos(d);
                                    
                                    const lastTask = requests
                                        .filter(r => r.driverId === d.id && (r.status === RequestStatus.COMPLETED || r.status === RequestStatus.DELIVERED))
                                        .sort((a, b) => (Math.max(b.deliveredAt || 0, b.updatedAt || 0)) - (Math.max(a.deliveredAt || 0, a.updatedAt || 0)))[0];
                                    const lastArrivalBranch = lastTask ? branches.find(b => b.id === lastTask.requesterBranchId) : null;

                                    return (
                                    <div key={d.id} className={`p-4 border rounded-2xl flex flex-col gap-3 transition-all hover:shadow-lg ${d.isAvailable !== false ? 'bg-white border-slate-100 shadow-sm' : 'bg-slate-50 border-slate-200 grayscale opacity-80'}`}>
                                        <div className="flex items-center gap-4">
                                            <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center text-2xl border shadow-inner">{d.isAvailable !== false ? (load > 0 ? '🚚' : '🛵') : '💤'}</div>
                                            <div className="flex-1">
                                                <div className="flex justify-between items-start">
                                                    <h4 className="font-black text-base text-slate-900">{d.name}</h4>
                                                    <button onClick={() => setHistoryModalDriver(d)} className="p-1 rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition" title="سجل الرحلات"><History size={16}/></button>
                                                </div>
                                                <div className="flex items-center gap-2 mt-0.5"><span className={`w-2 h-2 rounded-full ${d.isAvailable !== false ? 'bg-green-500 animate-pulse' : 'bg-slate-400'}`}></span><span className="text-[10px] text-slate-500 font-black uppercase tracking-wider">{d.isAvailable !== false ? 'متصل' : 'غير متصل'}</span></div>
                                            </div>
                                            <div className="text-left"><span className={`px-2.5 py-1 rounded-lg text-[11px] font-black border ${load > 5 ? 'bg-red-50 text-red-600 border-red-100' : 'bg-orange-100 text-orange-700 border-orange-200'}`}>{load} مهام</span></div>
                                        </div>
                                        <div className="grid grid-cols-1 gap-2 pt-2 border-t border-slate-50">
                                            
                                            {/* Shift Start Point */}
                                            <div className="flex items-start justify-between group">
                                                <div className="flex items-start gap-2">
                                                    <MapPinned size={14} className="text-slate-400 mt-0.5" />
                                                    <div className="flex flex-col">
                                                        <span className="text-[9px] text-slate-400 font-black uppercase">نقطة الانطلاق (الوردية)</span>
                                                        <span className="text-slate-600 font-bold text-xs">{d.startLocation?.name || 'غير محددة'}</span>
                                                    </div>
                                                </div>
                                                <button onClick={() => startEditStartLocation(d)} className="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition-all shadow-sm border border-slate-100"><Edit2 size={12}/></button>
                                            </div>

                                            {/* Last Arrival (Dynamic) */}
                                            {lastArrivalBranch && (
                                                <div className="flex items-start gap-2 bg-green-50 p-1.5 rounded-lg border border-green-100 animate-fade-in">
                                                    <CheckCircle2 size={14} className="text-green-600 mt-0.5" />
                                                    <div className="flex flex-col">
                                                        <span className="text-[9px] text-green-700 font-black uppercase">آخر وصول: {lastArrivalBranch.name}</span>
                                                        <span className="text-[9px] text-green-600 font-bold">يتم التوجيه منه حالياً</span>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Live GPS (Dynamic) */}
                                            {posData.isLive && (
                                                <div className="flex items-start gap-2 bg-blue-50 p-1.5 rounded-lg border border-blue-100 animate-fade-in">
                                                    <LocateFixed size={14} className="text-blue-600 mt-0.5 animate-pulse" />
                                                    <div className="flex flex-col">
                                                        <span className="text-[9px] text-blue-700 font-black uppercase">موقع ميداني (GPS)</span>
                                                        <span className="text-[9px] text-blue-600 font-bold">متصل الآن</span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="flex items-center justify-between text-[10px] font-black text-slate-400 mt-1"><span>وقت الرحلة المتوقع:</span><span className="text-slate-800 font-mono">~ {route ? Math.round(route.totalDistanceKm * 4 + route.stops.length * 8) : 0} د</span></div>
                                        </div>
                                        <button onClick={() => toggleDriverAvailability(d)} className={`mt-2 w-full py-2.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-2 transition-all ${d.isAvailable !== false ? 'bg-red-50 text-red-600 hover:bg-red-600 hover:text-white border border-red-100' : 'bg-green-600 text-white hover:bg-green-700 shadow-md'}`}>{d.isAvailable !== false ? <Ban size={14}/> : <Power size={14}/>}{d.isAvailable !== false ? 'إيقاف' : 'تشغيل'}</button>
                                    </div>
                                )})}
                             </div>
                        )}
                        {listTab === 'ACTIVE_ROUTES' && <div className="h-full"><DriverTable routes={activeRoutes} onRefresh={() => {}} /></div>}
                    </div>
                )}
            </div>
        </div>
        <div className={`flex-1 bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden relative ${viewMode === 'MAP' ? 'block' : 'hidden'}`}>
            <div ref={mapContainerRef} className="w-full h-full z-0"></div>
            <div className="absolute top-4 left-4 z-[400] space-y-3">
                <button onClick={() => setAutoFit(!autoFit)} className={`p-3 rounded-xl shadow-2xl border transition-all ${autoFit ? 'bg-orange-600 text-white border-orange-700' : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'}`} title="توسيط تلقائي"><Crosshair size={22}/></button>
                <div className="bg-white/90 backdrop-blur-md p-3 rounded-2xl shadow-2xl border border-slate-200 w-44">
                    <p className="text-[10px] font-black text-slate-400 uppercase mb-2 border-b border-slate-100 pb-1">مفتاح الخريطة</p>
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-700"><div className="w-2.5 h-2.5 rounded-full bg-green-500 shadow-sm"></div> متاح</div>
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-700"><div className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse"></div> في مهمة</div>
                        <div className="flex items-center gap-2 text-[10px] font-bold text-blue-600"><LocateFixed size={12}/> تتبع حي (GPS)</div>
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500"><History size={12}/> موقع تقديري</div>
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-900"><div className="w-2 h-2 bg-slate-900 rounded-full"></div> موقعك (الإدارة)</div>
                    </div>
                </div>
            </div>
            <div className="absolute bottom-4 right-4 z-[400] bg-slate-900/90 backdrop-blur-md text-white px-4 py-2.5 rounded-2xl shadow-2xl border border-white/10 flex items-center gap-3"><div className="flex items-center gap-2"><ArrowUp size={16} className="text-orange-500" /><span className="text-[10px] font-black uppercase tracking-tighter">Smart Routing: Active (Single Direction)</span></div><div className="w-px h-4 bg-white/20"></div><div className="text-[10px] font-black opacity-70">المرور: {getTrafficMultiplier()}x</div></div>
        </div>
      </div>
      )}
      
      {editingLocDriver && (
        <div className="fixed inset-0 bg-black/70 z-[500] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in"><div className="bg-white rounded-3xl shadow-2xl p-6 max-w-md w-full border-t-8 border-slate-900 overflow-hidden"><div className="flex justify-between items-center mb-6"><h3 className="text-xl font-black text-slate-900 flex items-center gap-2"><MapPinned className="text-blue-500"/> تعيين نقطة الانطلاق</h3><button onClick={() => setEditingLocDriver(null)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button></div><div className="space-y-4"><p className="text-black font-bold text-slate-500 mb-4">أدخل بيانات الموقع لـ: <span className="text-blue-600">{editingLocDriver.name}</span></p>
        
        <div className="mb-4 bg-orange-50 p-3 rounded-xl border border-orange-100">
            <label className="text-[10px] font-black text-orange-600 uppercase block mb-1">اختر من الفروع المسجلة</label>
            <div className="relative">
                <Store className="absolute right-3 top-1/2 -translate-y-1/2 text-orange-400" size={16} />
                <select
                    className="w-full pr-10 pl-3 py-2 border border-orange-200 rounded-lg text-xs font-bold outline-none focus:ring-2 focus:ring-orange-500 bg-white text-black"
                    onChange={(e) => {
                        if (e.target.value === 'LAST_ARRIVAL' && editingDriverLastBranch) {
                            setLocForm({
                                name: `آخر وصول: ${editingDriverLastBranch.name}`,
                                lat: editingDriverLastBranch.location.lat,
                                lng: editingDriverLastBranch.location.lng
                            });
                        } else {
                            const b = branches.find(br => br.id === e.target.value);
                            if (b) {
                                setLocForm({
                                    name: b.name,
                                    lat: b.location.lat,
                                    lng: b.location.lng
                                });
                            }
                        }
                    }}
                    defaultValue=""
                >
                    <option value="" disabled>اختر الفرع لتحديد الموقع تلقائياً...</option>
                    {editingDriverLastBranch && (
                        <option value="LAST_ARRIVAL" className="font-black text-blue-700 bg-blue-50">
                            📍 آخر وصول: {editingDriverLastBranch.name} ({editingDriverLastTask ? new Date(editingDriverLastTask.deliveredAt || editingDriverLastTask.updatedAt || 0).toLocaleDateString('ar-EG') : ''})
                        </option>
                    )}
                    {branches.map(b => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                </select>
            </div>
        </div>

        <div><label className="text-[10px] font-black text-slate-400 uppercase block mb-1">اسم الموقع</label><input type="text" className="w-full p-3 border rounded-xl font-black text-sm outline-none focus:ring-2 focus:ring-blue-500" value={locForm.name} onChange={e => setLocForm({...locForm, name: e.target.value})} /></div><div className="grid grid-cols-2 gap-3"><div><label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Lat</label><input type="number" step="any" className="w-full p-3 border rounded-xl font-mono text-sm outline-none focus:ring-2 focus:ring-blue-500" value={locForm.lat} onChange={e => setLocForm({...locForm, lat: parseFloat(e.target.value) || 0})} /></div><div><label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Lng</label><input type="number" step="any" className="w-full p-3 border rounded-xl font-mono text-sm outline-none focus:ring-2 focus:ring-blue-500" value={locForm.lng} onChange={e => setLocForm({...locForm, lng: parseFloat(e.target.value) || 0})} /></div></div><div className="pt-4 flex gap-3"><button onClick={handleSaveStartLocation} className="flex-1 bg-slate-900 text-white py-3 rounded-xl font-black shadow-lg hover:bg-black transition-all">حفظ البيانات</button></div></div></div></div>
      )}

      {/* Driver History Modal */}
      {historyModalDriver && (
        <div className="fixed inset-0 bg-black/70 z-[500] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-lg w-full border-t-8 border-purple-600 overflow-hidden max-h-[80vh] flex flex-col">
                <div className="flex justify-between items-center mb-4 shrink-0">
                    <h3 className="text-xl font-black text-slate-900 flex items-center gap-2"><History className="text-purple-600"/> سجل رحلات: {historyModalDriver.name}</h3>
                    <button onClick={() => setHistoryModalDriver(null)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
                </div>
                
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {driverHistory.length === 0 ? (
                        <div className="text-center py-10 text-slate-400">لا يوجد سجل رحلات سابق</div>
                    ) : (
                        <table className="w-full text-right text-sm">
                            <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0">
                                <tr>
                                    <th className="p-3">التاريخ</th>
                                    <th className="p-3">عدد المهام</th>
                                    <th className="p-3">المسافة المقطوعة</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {driverHistory.map((h, i) => (
                                    <tr key={i} className="hover:bg-slate-50">
                                        <td className="p-3 font-mono text-slate-700">{new Date(h.date).toLocaleDateString('ar-EG')}</td>
                                        <td className="p-3 font-bold text-slate-900">{h.count}</td>
                                        <td className="p-3 font-mono text-slate-600">{h.distance.toFixed(1)} km</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
      )}

      <style>{`.route-tooltip { background-color: white !important; border-radius: 12px !important; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1) !important; border: 1px solid #e2e8f0 !important; } .leaflet-tooltip-top:before { border-top-color: white !important; }`}</style>
    </div>
  );
};

const TabSwitchBtn = ({ active, onClick, icon, label, color = "bg-slate-900" }: { active: boolean, onClick: () => void, icon: any, label: string, color?: string }) => (
    <button onClick={onClick} className={`px-5 py-2 rounded-lg flex items-center gap-2 text-black font-black transition ${active ? `${color} text-white shadow-md` : 'text-slate-400'}`}>{icon} {label}</button>
);

const TabBtn = ({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) => (<button onClick={onClick} className={`flex-1 py-3 px-2 rounded-xl font-black text-[10px] transition-all flex items-center justify-center gap-2 border-b-4 ${active ? 'bg-white border-orange-600 text-orange-700 shadow-sm' : 'bg-slate-50 border-transparent text-slate-500 hover:bg-white hover:border-slate-200'}`}>{icon} {label}</button>);

const ArchiveSelector = ({ label, value, onChange, options }: { label: string, value: string, onChange: (v: string) => void, options: User[] }) => (
    <div className="flex flex-col"><label className="text-[9px] font-black text-slate-400 uppercase px-1 mb-1">{label}</label><select className="bg-white border border-slate-200 p-2 rounded-lg text-black font-bold w-48 outline-none focus:ring-2 focus:ring-blue-500" value={value} onChange={e => onChange(e.target.value)}><option value="">-- اختر --</option>{options.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
);

export default DistributionView;

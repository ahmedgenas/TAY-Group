
import { TransferRequest, RequestStatus, Stock, Branch, Product, ShortageReport, InventoryAuditStatus } from '../types';
import { fbAdd, fbUpdate, fbDelete, fbDeleteCollection, fbAtomicUpdateStatus, getDb, fbGet, queryCollection, fbWriteBatch } from './firebase';
import { sanitizeData, getDistanceKm } from './utils';
import { doc, runTransaction, where, serverTimestamp, or } from 'firebase/firestore';

// --- Constants ---
const COLLECTION = {
  REQUESTS: 'requests',
  STOCKS: 'stocks',
  SHORTAGES: 'shortages',
  SYSTEM: 'system' // New collection for locks
} as const;

const CONFIG = {
  EXPIRATION_MS: 30 * 60 * 1000, // 30 Minutes
  CHECK_INTERVAL_MS: 2 * 60 * 1000, // 5 minutes check interval
  CLOCK_SKEW_TOLERANCE_MS: 1 * 60 * 1000, 
  ID_PREFIX: 'req',
  ID_RETRY_PREFIX: 'req-retry',
  ID_AUTO_PREFIX: 'req-auto'
} as const;

// --- Private Helpers ---

/**
 * Encapsulates the logic for finding the nearest branch with stock and creating a new request.
 */
const attemptAutoReorder = async (
  originalReq: TransferRequest,
  quantityNeeded: number,
  branches: Branch[],
  products: Product[],
  excludedBranchIds: string[],
  addNotification: (msg: string, type: 'info' | 'warning' | 'error' | 'success') => void,
  context: 'EXPIRED' | 'REJECTED' | 'DEFICIT',
  cachedStocks: Stock[] = [] // OPTIMIZATION: Accept cached stocks
) => {
  const requesterBranch = branches.find(b => b.id === originalReq.requesterBranchId);
  if (!requesterBranch) return;

  // --- 1. Busy Branch Detection ---
  let busyBranchIds: string[] = [];
  try {
      const activeRequests = await queryCollection(COLLECTION.REQUESTS, [
          where('productCode', '==', originalReq.productCode),
          where('status', 'in', [
              RequestStatus.PENDING, 
              RequestStatus.AWAITING_AREA_APPROVAL,
              RequestStatus.APPROVED,
              RequestStatus.DISTRIBUTION
          ])
      ]);
      
      const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000);
      busyBranchIds = activeRequests
        .filter((r: any) => r.createdAt >= oneDayAgo)
        .map((r: any) => r.targetBranchId);
        
  } catch (e) {
      console.warn("AutoReorder: Could not check busy branches, proceeding with basic logic", e);
  }

  // --- 2. Exclusion List Compilation ---
  const historyExclusions = new Set([
      ...excludedBranchIds,
      ...busyBranchIds,
      originalReq.requesterBranchId,
      originalReq.targetBranchId,
      ...(originalReq.attemptedBranchIds || [])
  ]);

  // --- 3. Candidate Search & Filtering ---
  let candidates: { branchId: string, qty: number, distance: number, hasFullQty: boolean }[] = [];
  try {
      let stockDocs = [];
      
      if (cachedStocks && cachedStocks.length > 0) {
          stockDocs = cachedStocks.filter(s => s.productCode === originalReq.productCode && s.quantity > 0);
      } else {
          const rawDocs = await queryCollection(COLLECTION.STOCKS, [
              where('productCode', '==', originalReq.productCode)
          ]);
          stockDocs = rawDocs.filter((s: any) => s.quantity > 0);
      }

      candidates = stockDocs
        .map((s: any) => {
            // A. Exclusion Check
            if (historyExclusions.has(s.branchId)) return null;
            
            const b = branches.find(br => br.id === s.branchId);
            if (!b) return null;

            // B. Smart Region Match (Flexible Logic)
            // Rule: 
            // 1. If requester has NO region, they can request from anywhere.
            // 2. If requester HAS a region:
            //    - Allowed: Target is in SAME region.
            //    - Allowed: Target has NO region (Global/Main Warehouse).
            //    - Blocked: Target is in a DIFFERENT region.
            if (requesterBranch.region && b.region && b.region !== requesterBranch.region) {
                return null;
            }

            const distance = getDistanceKm(requesterBranch.location, b.location);
            return {
                branchId: s.branchId,
                qty: s.quantity,
                distance,
                hasFullQty: s.quantity >= quantityNeeded
            };
        })
        .filter((c): c is { branchId: string, qty: number, distance: number, hasFullQty: boolean } => c !== null);

      // --- 4. Ranking ---
      candidates.sort((a, b) => {
          // Priority 1: Full Fulfillment
          if (a.hasFullQty && !b.hasFullQty) return -1;
          if (!a.hasFullQty && b.hasFullQty) return 1;

          // Priority 2: Proximity (Nearest Neighbor)
          const distDiff = a.distance - b.distance;
          if (Math.abs(distDiff) > 2.0) return distDiff; 

          // Priority 3: Stock Depth
          return b.qty - a.qty;
      });

  } catch (e) {
      console.error("AutoReorder: Candidate search failed", e);
      return;
  }

  // --- 5. Execution or Failure Notification ---
  if (candidates.length > 0) {
      const bestCandidate = candidates[0];
      const product = products.find(p => p.code === originalReq.productCode);
      const branchName = branches.find(b => b.id === bestCandidate.branchId)?.name || 'Unknown';
      
      const newAttemptedIds = Array.from(new Set([
          ...(originalReq.attemptedBranchIds || []),
          originalReq.targetBranchId
      ]));

      const createdAt = Date.now();
      const expiresAt = createdAt + CONFIG.EXPIRATION_MS;
      
      const status = product?.isControlled ? RequestStatus.AWAITING_AREA_APPROVAL : RequestStatus.PENDING;

      const newReq: TransferRequest = {
          id: `${CONFIG.ID_AUTO_PREFIX}-${context.toLowerCase()}-${createdAt}-${Math.random().toString(36).substring(2, 5)}`,
          requesterBranchId: originalReq.requesterBranchId,
          targetBranchId: bestCandidate.branchId,
          productCode: originalReq.productCode,
          quantity: quantityNeeded,
          status,
          createdAt,
          expiresAt,
          attemptedBranchIds: newAttemptedIds
      };

      await RequestService.createRequest(newReq);

      let msg = '';
      const qtyWarning = !bestCandidate.hasFullQty ? ` (يتوفر ${bestCandidate.qty} فقط)` : '';
      
      if (context === 'EXPIRED') msg = `انتهاء مهلة الطلب: تم التحويل تلقائياً لفرع ${branchName}${qtyWarning}`;
      else if (context === 'REJECTED') msg = `تم رفض الطلب: تم التحويل تلقائياً لفرع ${branchName}${qtyWarning}`;
      else if (context === 'DEFICIT') msg = `عجز الكمية: تم طلب المتبقي (${quantityNeeded}) من ${branchName}${qtyWarning}`;

      if (product?.isControlled) msg += ' - بانتظار موافقة المنطقة';
      
      addNotification(msg, 'info');

  } else {
      let msg = '';
      
      // FALLBACK: If context is DEFICIT (Partial Approval), auto-report shortage
      if (context === 'DEFICIT') {
          const report: ShortageReport = { 
              id: `sh-auto-${Date.now()}`, 
              requesterBranchId: originalReq.requesterBranchId, 
              productCode: originalReq.productCode, 
              requestedQuantity: quantityNeeded, 
              status: 'OPEN', 
              createdAt: Date.now() 
          };
          const cleanReport = sanitizeData(report);
          cleanReport.id = report.id;
          cleanReport.createdAt = serverTimestamp();
          
          try {
              await fbAdd(COLLECTION.SHORTAGES, cleanReport);
              msg = `عجز الكمية: لم يتم العثور على بديل، تم تسجيل المتبقي (${quantityNeeded}) في النواقص تلقائياً.`;
              addNotification(msg, 'warning');
          } catch (e) {
              console.error("Failed to auto-report shortage", e);
          }
          return;
      }

      if (context === 'EXPIRED') msg = `فشل الطلب (وقت): لا توجد فروع بديلة متاحة حالياً في النطاق الجغرافي المسموح.`;
      else if (context === 'REJECTED') msg = `فشل الطلب (رفض): لا توجد فروع بديلة متاحة حالياً في النطاق الجغرافي المسموح.`;
      
      addNotification(msg, 'warning');
  }
};

export const RequestService = {
  createRequest: async (req: TransferRequest) => {
    const cleanData = sanitizeData(req);
    cleanData.createdAt = (typeof req.createdAt === 'number') ? req.createdAt : Date.now();
    if (req.id) cleanData.id = req.id;
    return await fbAdd(COLLECTION.REQUESTS, cleanData);
  },

  createBulkRequest: async (
    requesterBranchId: string, 
    items: {productCode: string, quantity: number, targetBranchId: string}[], 
    products: Product[], 
    addNotification: (msg: string, type: any) => void
  ) => {
      const promises = items.map(async (item) => {
          const product = products.find(p => p.code === item.productCode);
          const initialStatus = product?.isControlled ? RequestStatus.AWAITING_AREA_APPROVAL : RequestStatus.PENDING;
          const createdAt = Date.now();

          const req: TransferRequest = {
            id: `${CONFIG.ID_PREFIX}-${createdAt}-${Math.random().toString(36).substring(2, 7)}`,
            requesterBranchId,
            targetBranchId: item.targetBranchId,
            productCode: item.productCode,
            quantity: item.quantity,
            status: initialStatus,
            createdAt: createdAt,
            expiresAt: createdAt + CONFIG.EXPIRATION_MS,
            attemptedBranchIds: []
          };
          
          if(product?.isControlled) {
              addNotification(`الطلب ${product?.name} خاضع للإشراف، تم إرساله لمدير المنطقة للاعتماد.`, 'warning');
          }
          
          return await RequestService.createRequest(req);
      });
      return Promise.all(promises);
  },

  updateRequestQuantity: async (requestId: string, newQuantity: number) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { quantity: newQuantity });
  },

  approveAreaRequest: async (requestId: string) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        status: RequestStatus.PENDING, 
        updatedAt: Date.now(), 
        expiresAt: Date.now() + CONFIG.EXPIRATION_MS 
    });
  },

  approveRequest: async (
    requestId: string, 
    issueNumber: string, 
    issuedQuantity: number, 
    allRequests: TransferRequest[], 
    branches: Branch[],
    products: Product[],
    addNotification: (msg: string, type: any) => void
  ) => {
      const db = getDb();
      const originalReq = allRequests.find(r => r.id === requestId);
      
      if (!originalReq) return;

      const stockId = `${originalReq.targetBranchId}_${originalReq.productCode}`;
      const requestRef = doc(db, COLLECTION.REQUESTS, requestId);
      const stockRef = doc(db, COLLECTION.STOCKS, stockId);

      try {
          await runTransaction(db, async (transaction) => {
              const stockDoc = await transaction.get(stockRef);
              
              if (stockDoc.exists()) {
                  const currentQty = stockDoc.data().quantity || 0;
                  const newQty = Math.max(0, currentQty - issuedQuantity);
                  transaction.update(stockRef, { quantity: newQty, updatedAt: serverTimestamp() });
              }

              transaction.update(requestRef, { 
                  status: RequestStatus.DELIVERED, 
                  issueNumber, 
                  issuedQuantity, 
                  respondedAt: serverTimestamp(), 
                  updatedAt: serverTimestamp(),
                  expiresAt: Date.now() + CONFIG.EXPIRATION_MS
              });
          });
      } catch (e) {
          console.error("Approve Transaction Failed:", e);
          addNotification("حدث خطأ أثناء اعتماد الطلب، يرجى المحاولة مرة أخرى", "error");
          throw e;
      }

      if (issuedQuantity < originalReq.quantity) {
          const deficit = originalReq.quantity - issuedQuantity;
          if (deficit > 0) {
              await attemptAutoReorder(
                  originalReq,
                  deficit,
                  branches,
                  products,
                  [],
                  addNotification,
                  'DEFICIT'
              );
          }
      }
  },

  rejectRequest: async (
    requestId: string, 
    reason: string,
    allRequests: TransferRequest[], 
    branches: Branch[],
    products: Product[],
    addNotification: (msg: string, type: any) => void
  ) => {
    const originalReq = allRequests.find(r => r.id === requestId);

    await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        status: RequestStatus.REJECTED, 
        rejectionReason: reason, 
        respondedAt: Date.now(), 
        updatedAt: Date.now() 
    });

    if (originalReq) {
        await attemptAutoReorder(
            originalReq,
            originalReq.quantity,
            branches,
            products,
            [],
            addNotification,
            'REJECTED'
        );
    }
  },

  handleExpiredRequest: async (
    requestId: string,
    allRequests: TransferRequest[],
    branches: Branch[],
    products: Product[],
    addNotification: (msg: string, type: any) => void,
    cachedStocks: Stock[] = [] // OPTIMIZATION
  ) => {
      const originalReq = allRequests.find(r => r.id === requestId);
      
      if (!originalReq || originalReq.status !== RequestStatus.PENDING) return;

      const success = await fbAtomicUpdateStatus(
          COLLECTION.REQUESTS,
          requestId,
          RequestStatus.PENDING, 
          RequestStatus.EXPIRED, 
          { updatedAt: Date.now() }
      );

      if (!success) return; 

      await attemptAutoReorder(
          originalReq,
          originalReq.quantity,
          branches,
          products,
          [],
          addNotification,
          'EXPIRED',
          cachedStocks
      );
  },

  processAutomaticUpdates: async (
    requests: TransferRequest[],
    stocks: Stock[], 
    branches: Branch[],
    products: Product[],
    addNotification: (msg: string, type: any) => void,
    lockContextId: string = 'global' 
  ) => {
      const now = Date.now();
      const safeCutOffTime = now - CONFIG.CLOCK_SKEW_TOLERANCE_MS;

      const expiredRequests = requests.filter(r => 
          !r.deleted &&
          r.status === RequestStatus.PENDING && 
          r.expiresAt && 
          r.expiresAt < safeCutOffTime
      );

      if (expiredRequests.length === 0) return;

      const db = getDb();
      const lockRef = doc(db, COLLECTION.SYSTEM, `scheduler_${lockContextId}`);

      const shouldRun = await runTransaction(db, async (transaction) => {
          const sfDoc = await transaction.get(lockRef);
          
          if (!sfDoc.exists()) {
              transaction.set(lockRef, { lastRun: now });
              return true;
          }

          const lastRun = sfDoc.data().lastRun || 0;
          if (now - lastRun > CONFIG.CHECK_INTERVAL_MS) {
              transaction.update(lockRef, { lastRun: now });
              return true;
          }

          return false; 
      });

      if (!shouldRun) return; 

      if (expiredRequests.length > 0) {
          console.log(`[Auto-Scheduler:${lockContextId}] Processing expired requests...`);
          const batch = expiredRequests.slice(0, 5);
          for (const req of batch) {
              await RequestService.handleExpiredRequest(
                  req.id, 
                  requests, 
                  branches, 
                  products,
                  addNotification,
                  stocks 
              );
          }
      }
  },

  fetchArchivedRequests: async (startDate: number, endDate: number, branchId?: string) => {
      const constraints: any[] = [
          where('createdAt', '>=', startDate),
          where('createdAt', '<=', endDate)
      ];
      if (branchId) {
          constraints.push(
              or(
                  where('requesterBranchId', '==', branchId),
                  where('targetBranchId', '==', branchId)
              )
          );
      }
      return await queryCollection(COLLECTION.REQUESTS, constraints);
  },

  cancelRequest: async (requestId: string) => {
      const db = getDb();
      const ref = doc(db, COLLECTION.REQUESTS, requestId);

      try {
          await runTransaction(db, async (transaction) => {
              const docSnap = await transaction.get(ref);
              if (!docSnap.exists()) throw "Request does not exist!";
              
              const currentStatus = docSnap.data().status;
              
              if (currentStatus === RequestStatus.PENDING || currentStatus === RequestStatus.AWAITING_AREA_APPROVAL) {
                  transaction.update(ref, { 
                      status: RequestStatus.CANCELLED,
                      updatedAt: serverTimestamp()
                  });
              } else {
                  throw "لا يمكن إلغاء الطلب لأنه تم التعامل معه بالفعل.";
              }
          });
      } catch (e) {
          console.error("Cancel Request Failed:", e);
          throw e;
      }
  },

  deleteRequest: async (requestId: string) => {
    return await fbDelete(COLLECTION.REQUESTS, requestId);
  },

  deleteAllRequests: async () => {
    return await fbDeleteCollection(COLLECTION.REQUESTS);
  },

  assignDriver: async (requestId: string, driverId: string) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        driverId, 
        status: RequestStatus.ASSIGNED,
        updatedAt: Date.now()
    });
  },

  transferShipments: async (requestIds: string[], newDriverId: string) => {
    const items = requestIds.map(id => ({
        id,
        driverId: newDriverId,
        status: RequestStatus.ASSIGNED,
        updatedAt: Date.now()
    }));
    return await fbWriteBatch(COLLECTION.REQUESTS, items);
  },

  unassignRequests: async (requestIds: string[]) => {
    const items = requestIds.map(id => ({
        id,
        driverId: '', 
        status: RequestStatus.DISTRIBUTION,
        updatedAt: Date.now()
    }));
    return await fbWriteBatch(COLLECTION.REQUESTS, items);
  },

  confirmPickup: async (requestId: string) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        status: RequestStatus.PICKED_UP, 
        pickedUpAt: Date.now(), // FIX: Use Date.now() for consistency
        updatedAt: Date.now() 
    });
  },

  completeDelivery: async (requestId: string) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        status: RequestStatus.DELIVERED, 
        deliveredAt: Date.now(), // FIX: Use Date.now() for consistency
        updatedAt: Date.now() 
    });
  },

  confirmReception: async (requestId: string, receiptNumber: string) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        status: RequestStatus.COMPLETED, 
        receiptNumber, 
        updatedAt: Date.now(),
        completedAt: Date.now() // FIX: Use Date.now() for consistency
    });
  },

  // --- Shortages ---
  reportShortage: async (requesterBranchId: string, productCode: string, quantity: number) => {
    const report: ShortageReport = { 
        id: `sh-${Date.now()}`, 
        requesterBranchId, 
        productCode, 
        requestedQuantity: quantity, 
        status: 'OPEN', 
        createdAt: Date.now() 
    };
    const cleanData = sanitizeData(report);
    cleanData.id = report.id;
    cleanData.createdAt = serverTimestamp();
    return await fbAdd(COLLECTION.SHORTAGES, cleanData);
  },

  resolveShortage: async (reportId: string, providedQuantity: number) => {
    return await fbUpdate(COLLECTION.SHORTAGES, reportId, { 
        status: 'RESOLVED', 
        providedQuantity, 
        resolvedAt: Date.now() // Fix
    });
  },

  archiveShortageNotification: async (reportId: string) => {
    return await fbUpdate(COLLECTION.SHORTAGES, reportId, { archivedByRequester: true });
  },

  // --- Discrepancy ---
  resolveDiscrepancy: async (requestId: string, status: InventoryAuditStatus, note: string) => {
    return await fbUpdate(COLLECTION.REQUESTS, requestId, { 
        inventoryStatus: status, 
        inventoryNote: note,
        updatedAt: Date.now() // Fix
    });
  }
};

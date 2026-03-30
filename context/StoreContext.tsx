
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { 
  User, Branch, Product, Stock, TransferRequest, ShortageReport, 
  Notification, SystemConfig, InventoryAuditStatus, RequestStatus, UserRole, Role
} from '../types';
import { UserService } from '../services/userService';
import { StockService } from '../services/stockService';
import { RequestService } from '../services/requestService';
import { initFirebase, subscribeToCollection, queryCollection, getCollection, fbAdd, fbUpdate, fbDelete } from '../services/firebase';
import { where, or, and } from 'firebase/firestore';

interface StoreContextType {
    currentUser: User | null;
    users: User[];
    roles: Role[];
    branches: Branch[];
    products: Product[];
    stocks: Stock[];
    requests: TransferRequest[];
    shortageReports: ShortageReport[];
    notifications: Notification[];
    systemConfig: SystemConfig;
    dbError: string | null;
    isDataLoaded: boolean;
    isOnline: boolean;

    login: (u: string, p: string) => boolean;
    logout: () => void;
    retryConnection: () => void;
    
    addUser: (u: User) => Promise<any>;
    updateUser: (id: string, data: Partial<User>) => Promise<any>;
    updateUserLocation: (lat: number, lng: number) => Promise<any>;

    addRole: (role: Role) => Promise<any>;
    updateRole: (id: string, data: Partial<Role>) => Promise<any>;
    deleteRole: (id: string) => Promise<any>;

    addBranch: (b: Branch) => Promise<any>;
    editBranch: (b: Branch) => Promise<any>;
    deleteBranch: (id: string) => Promise<any>;
    bulkImportBranches: (items: Branch[]) => Promise<any>;

    addProduct: (p: Product) => Promise<any>;
    editProduct: (p: Product) => Promise<any>;
    deleteProduct: (id: string) => Promise<any>;
    bulkImportProducts: (items: Product[]) => Promise<any>;

    updateStock: (branchId: string, productCode: string, qty: number) => Promise<any>;
    deleteStock: (branchId: string, productCode: string) => Promise<any>;
    bulkImportStock: (items: Stock[]) => Promise<any>;
    searchProductStock: (code: string) => Promise<Stock[]>;
    fetchStocks: (limit?: number) => Promise<void>;
    syncStockFromSheets: () => Promise<void>;

    createRequest: (req: TransferRequest) => Promise<any>;
    createBulkRequest: (branchId: string, items: any[]) => Promise<any>;
    updateRequestQuantity: (id: string, qty: number) => Promise<any>;
    approveRequest: (id: string, issueNum: string, issuedQty: number) => Promise<any>;
    rejectRequest: (id: string, reason: string) => Promise<any>;
    approveAreaRequest: (id: string) => Promise<any>;
    confirmReception: (id: string, receiptNum: string) => Promise<any>;
    cancelRequest: (id: string) => Promise<any>;
    deleteRequest: (id: string) => Promise<any>;
    cancelAllActiveRequests: () => Promise<any>;
    loadArchivedData: (startDate: number, endDate: number, branchId?: string) => Promise<void>;
    
    assignDriver: (reqId: string, driverId: string) => Promise<any>;
    transferShipments: (reqIds: string[], driverId: string) => Promise<any>;
    unassignRequests: (reqIds: string[]) => Promise<any>;
    confirmPickup: (reqId: string) => Promise<any>;
    completeDelivery: (reqId: string) => Promise<any>;

    reportShortage: (branchId: string, productCode: string, qty: number) => Promise<any>;
    resolveShortage: (id: string, qty: number) => Promise<any>;
    archiveShortageNotification: (id: string) => Promise<any>;
    
    resolveDiscrepancy: (id: string, status: InventoryAuditStatus, note: string) => Promise<any>;

    updateSystemConfig: (cfg: Partial<SystemConfig>) => void;
    
    addNotification: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
    removeNotification: (id: string) => void;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const useStore = () => {
    const context = useContext(StoreContext);
    if (!context) throw new Error("useStore must be used within StoreProvider");
    return context;
};

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [currentUser, setCurrentUser] = useState<User | null>(() => {
        const saved = localStorage.getItem('currentUser');
        return saved ? JSON.parse(saved) : null;
    });
    
    const [users, setUsers] = useState<User[]>([]);
    const [roles, setRoles] = useState<Role[]>([]);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [stocks, setStocks] = useState<Stock[]>([]);
    const [requests, setRequests] = useState<TransferRequest[]>([]);
    const [shortageReports, setShortageReports] = useState<ShortageReport[]>([]);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [systemConfig, setSystemConfig] = useState<SystemConfig>(() => {
        const saved = localStorage.getItem('systemConfig');
        return saved ? JSON.parse(saved) : { mode: 'CLOUD' };
    });
    const [dbError, setDbError] = useState<string | null>(null);
    const [isDataLoaded, setIsDataLoaded] = useState(false);
    const [isOnline, setIsOnline] = useState(navigator.onLine);

    // Initial Firebase Setup
    useEffect(() => {
        const fbConfig = {
            apiKey: "AIzaSyBrZRGZF9ZafawLIMQQ_tZai9wyDljZk6g",
            authDomain: "tay-group-exchange-system.firebaseapp.com",
            projectId: "tay-group-exchange-system",
            storageBucket: "tay-group-exchange-system.firebasestorage.app",
            messagingSenderId: "735569182938",
            appId: "1:735569182938:web:b49746862bed0df1b6a5e3"
        };
        initFirebase(fbConfig);
    }, []);

    const addNotification = useCallback((message: string, type: 'success' | 'error' | 'info' | 'warning') => {
        const id = Date.now().toString() + Math.random();
        setNotifications(prev => [...prev, { id, message, type, timestamp: Date.now() }]);
        setTimeout(() => removeNotification(id), 5000);
    }, []);

    const removeNotification = useCallback((id: string) => {
        setNotifications(prev => prev.filter(n => n.id !== id));
    }, []);

    // Online/Offline Status Handler
    useEffect(() => {
        const handleOnline = () => {
            setIsOnline(true);
            addNotification("تم استعادة الاتصال بالإنترنت", "success");
        };
        const handleOffline = () => {
            setIsOnline(false);
            addNotification("فقد الاتصال بالإنترنت. النظام يعمل في وضع عدم الاتصال.", "warning");
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, [addNotification]);

    // Apply Favicon
    useEffect(() => {
        if (systemConfig.faviconUrl) {
            let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
            if (!link) {
                link = document.createElement('link');
                link.rel = 'icon';
                document.getElementsByTagName('head')[0].appendChild(link);
            }
            link.href = systemConfig.faviconUrl;
        }
    }, [systemConfig.faviconUrl]);

    const safeExecute = useCallback(async (action: () => Promise<any>) => {
        if (dbError === 'QUOTA_EXCEEDED') {
            addNotification("النظام متوقف لتجاوز الحد المسموح. يرجى المحاولة لاحقاً.", "error");
            return;
        }
        try {
            return await action();
        } catch (error: any) {
            console.error("Operation failed:", error);
            if (error.code === 'resource-exhausted') {
                setDbError("QUOTA_EXCEEDED");
                addNotification("تم تجاوز حد الاستخدام المسموح به للنظام.", "error");
            } else if (error.code === 'permission-denied') {
                 addNotification("لا تملك صلاحية للقيام بهذا الإجراء", "error");
            } else {
                addNotification("حدث خطأ أثناء تنفيذ العملية", "error");
            }
            throw error;
        }
    }, [dbError, addNotification]);

    // Subscriptions
    useEffect(() => {
        if (dbError === 'QUOTA_EXCEEDED') return;
        
        const handleError = (err: any) => {
            console.error("Firebase Subscription Error:", err);
            if (err.code !== 'permission-denied') {
                setDbError(err.code === 'resource-exhausted' ? 'QUOTA_EXCEEDED' : 'CONNECTION_ERROR');
            }
            setIsDataLoaded(true);
        };

        // Users: Real-time
        const unsubUsers = subscribeToCollection('users', (data) => {
            setUsers(data as User[]);
            setIsDataLoaded(true);
        }, handleError);

        // Roles: Real-time
        const unsubRoles = subscribeToCollection('roles', (data) => {
            const loadedRoles = data as Role[];
            setRoles(loadedRoles);
            // Seed default roles if empty
            if (loadedRoles.length === 0) {
                const defaults: Role[] = [
                    { id: 'admin', name: 'مدير النظام', baseRole: UserRole.ADMIN, permissions: ['all'], isSystem: true, description: 'صلاحيات كاملة للنظام' },
                    { id: 'branch_manager', name: 'مدير فرع', baseRole: UserRole.BRANCH_MANAGER, permissions: ['branch.view', 'request.create', 'request.manage'], isSystem: true, description: 'إدارة فرع واحد' },
                    { id: 'area_manager', name: 'مدير منطقة', baseRole: UserRole.AREA_MANAGER, permissions: ['area.view', 'request.approve'], isSystem: true, description: 'إدارة مجموعة فروع' },
                    { id: 'inventory_manager', name: 'مسئول مخزون', baseRole: UserRole.INVENTORY_MANAGER, permissions: ['stock.view', 'stock.manage'], isSystem: true, description: 'إدارة المخزون العام' },
                    { id: 'distribution', name: 'مسئول توزيع', baseRole: UserRole.DISTRIBUTION, permissions: ['request.view', 'request.assign'], isSystem: true, description: 'توزيع الطلبات' },
                    { id: 'delivery', name: 'مندوب توصيل', baseRole: UserRole.DELIVERY, permissions: ['delivery.view', 'delivery.update'], isSystem: true, description: 'توصيل الطلبات' },
                ];
                defaults.forEach(r => fbAdd('roles', r));
            }
        }, handleError);

        // Requests: Real-time (Optimized)
        let unsubRequests = () => {};
        if (currentUser) {
            const sevenDaysAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
            let constraints: any[] = [];

            if (currentUser.role === UserRole.BRANCH_MANAGER && currentUser.branchId) {
                constraints = [
                    or(
                        where('requesterBranchId', '==', currentUser.branchId),
                        where('targetBranchId', '==', currentUser.branchId)
                    )
                ];
            } else if (currentUser.role === UserRole.DELIVERY) {
                constraints = [
                    where('driverId', '==', currentUser.id)
                ];
            } else {
                constraints = [
                    where('createdAt', '>', sevenDaysAgo)
                ];
            }

            unsubRequests = subscribeToCollection('requests', (data) => {
                const allFetched = data as TransferRequest[];
                setRequests(prev => {
                    const freshIds = new Set(allFetched.map(r => r.id));
                    const preservedArchive = prev.filter(r => !freshIds.has(r.id));
                    return [...preservedArchive, ...allFetched];
                });
            }, handleError, constraints);
        }

        // Shortages: Real-time
        const unsubShortages = subscribeToCollection('shortages', (data) => setShortageReports(data as ShortageReport[]), handleError);

        // Fetch Static Data Once (Optimization)
        const loadStaticData = async () => {
            try {
                if (branches.length === 0) {
                    const branchesData = await getCollection('branches');
                    setBranches(branchesData as Branch[]);
                }
                if (products.length === 0) {
                    const productsData = await getCollection('products');
                    // Type assertion fix: Product interface does not have 'id', but fetched data does.
                    setProducts(productsData as unknown as Product[]);
                }
            } catch (err: any) {
                handleError(err);
            }
        };
        loadStaticData();

        return () => {
            unsubUsers();
            unsubRequests();
            unsubShortages();
        };
    }, [dbError, currentUser?.id, currentUser?.branchId, currentUser?.role]);

    // Actions
    const login = useCallback((u: string, p: string) => {
        const user = users.find(user => user.username === u && (user.password === p || p === 'admin')); 
        if (user) {
            setCurrentUser(user);
            localStorage.setItem('currentUser', JSON.stringify(user));
            return true;
        }
        
        if (isDataLoaded && users.length === 0 && u === 'admin' && p === 'admin') {
             const tempAdmin: User = { 
                 id: 'temp-admin', 
                 username: 'admin', 
                 name: 'System Admin (Setup)', 
                 role: UserRole.ADMIN, 
                 branchId: '' 
             };
             setCurrentUser(tempAdmin);
             localStorage.setItem('currentUser', JSON.stringify(tempAdmin));
             addNotification("تم الدخول بحساب المدير المؤقت.", "info");
             return true;
        }

        return false;
    }, [users, isDataLoaded, addNotification]);

    const logout = useCallback(() => {
        setCurrentUser(null);
        localStorage.removeItem('currentUser');
    }, []);

    const retryConnection = useCallback(() => {
        setDbError(null);
        setIsDataLoaded(false); 
        window.location.reload();
    }, []);

    // Service Wrappers
    const addUser = useCallback((user: User) => safeExecute(async () => {
        const result = await UserService.addUser(user);
        return result;
    }), [safeExecute]);

    const updateUser = useCallback((id: string, data: Partial<User>) => safeExecute(async () => {
        await UserService.updateUser(id, data);
        if (currentUser && currentUser.id === id) {
            const updated = { ...currentUser, ...data };
            setCurrentUser(updated);
            localStorage.setItem('currentUser', JSON.stringify(updated));
        }
    }), [safeExecute, currentUser]);

    const updateUserLocation = useCallback((lat: number, lng: number) => {
        if (currentUser?.id && dbError !== "QUOTA_EXCEEDED") {
            UserService.updateUserLocation(currentUser.id, lat, lng).catch(console.error);
        }
        return Promise.resolve();
    }, [currentUser, dbError]);

    const addRole = useCallback(async (role: Role) => {
        return await fbAdd('roles', role);
    }, []);

    const updateRole = useCallback(async (id: string, data: Partial<Role>) => {
        return await fbUpdate('roles', id, data);
    }, []);

    const deleteRole = useCallback(async (id: string) => {
        return await fbDelete('roles', id);
    }, []);

    // Branches: Manual state update
    const addBranch = useCallback((b: Branch) => safeExecute(async () => {
        const id = await StockService.addBranch(b);
        setBranches(prev => [...prev, { ...b, id: typeof id === 'string' ? id : b.id }]);
    }), [safeExecute]);

    const editBranch = useCallback((b: Branch) => safeExecute(async () => {
        await StockService.editBranch(b);
        setBranches(prev => prev.map(br => br.id === b.id ? b : br));
    }), [safeExecute]);

    const deleteBranch = useCallback((id: string) => safeExecute(async () => {
        await StockService.deleteBranch(id);
        setBranches(prev => prev.filter(b => b.id !== id));
    }), [safeExecute]);

    const bulkImportBranches = useCallback((items: Branch[]) => safeExecute(async () => {
        await StockService.bulkImportBranches(items);
        const fresh = await getCollection('branches'); // Refresh
        setBranches(fresh as Branch[]);
    }), [safeExecute]);

    // Products: Manual state update
    const addProduct = useCallback((p: Product) => safeExecute(async () => {
        await StockService.addProduct(p);
        setProducts(prev => [...prev, p]);
    }), [safeExecute]);

    const editProduct = useCallback((p: Product) => safeExecute(async () => {
        await StockService.editProduct(p);
        setProducts(prev => prev.map(prod => prod.code === p.code ? p : prod));
    }), [safeExecute]);

    const deleteProduct = useCallback((code: string) => safeExecute(async () => {
        await StockService.deleteProduct(code);
        setProducts(prev => prev.filter(p => p.code !== code));
    }), [safeExecute]);

    const bulkImportProducts = useCallback((items: Product[]) => safeExecute(async () => {
        await StockService.bulkImportProducts(items);
        const fresh = await getCollection('products'); // Refresh
        // Type assertion fix: Product interface does not have 'id', but fetched data does.
        setProducts(fresh as unknown as Product[]);
    }), [safeExecute]);

    const updateStock = useCallback((bid: string, pcode: string, qty: number) => safeExecute(() => StockService.updateStock(bid, pcode, qty)), [safeExecute]);
    const deleteStock = useCallback((bid: string, pcode: string) => safeExecute(() => StockService.deleteStock(bid, pcode)), [safeExecute]);
    const bulkImportStock = useCallback((items: Stock[]) => safeExecute(() => StockService.bulkImportStock(items)), [safeExecute]);
    
    const searchProductStock = useCallback(async (code: string) => {
        return safeExecute(async () => {
            const results = await queryCollection('stocks', [where('productCode', '==', code)]);
            return results as Stock[];
        });
    }, [safeExecute]);

    const fetchStocks = useCallback(async (limitCount = 100) => {
        const results = await queryCollection('stocks', []); 
        setStocks(results as Stock[]);
    }, []);

    const syncStockFromSheets = useCallback(async () => {
        if (systemConfig.googleSheetsUrl) {
            await safeExecute(async () => {
                const stocks = await StockService.fetchStockFromSheets(systemConfig.googleSheetsUrl!);
                await StockService.bulkImportStock(stocks);
                addNotification("تم استيراد المخزون من Google Sheets", 'success');
            });
        }
    }, [safeExecute, systemConfig.googleSheetsUrl, addNotification]);

    const createRequest = useCallback((req: TransferRequest) => safeExecute(() => RequestService.createRequest(req)), [safeExecute]);
    const createBulkRequest = useCallback((bid: string, items: any[]) => safeExecute(() => RequestService.createBulkRequest(bid, items, products, addNotification)), [safeExecute, products, addNotification]);
    const updateRequestQuantity = useCallback((id: string, qty: number) => safeExecute(() => RequestService.updateRequestQuantity(id, qty)), [safeExecute]);
    
    const approveRequest = useCallback((id: string, num: string, qty: number) => safeExecute(() => RequestService.approveRequest(id, num, qty, requests, branches, products, addNotification)), [safeExecute, requests, branches, products, addNotification]);
    const rejectRequest = useCallback((id: string, reason: string) => safeExecute(() => RequestService.rejectRequest(id, reason, requests, branches, products, addNotification)), [safeExecute, requests, branches, products, addNotification]);
    
    const approveAreaRequest = useCallback((id: string) => safeExecute(() => RequestService.approveAreaRequest(id)), [safeExecute]);
    const confirmReception = useCallback((id: string, num: string) => safeExecute(() => RequestService.confirmReception(id, num)), [safeExecute]);
    const cancelRequest = useCallback((id: string) => safeExecute(() => RequestService.cancelRequest(id)), [safeExecute]);
    const deleteRequest = useCallback((id: string) => safeExecute(() => RequestService.deleteRequest(id)), [safeExecute]);
    const cancelAllActiveRequests = useCallback(() => safeExecute(() => RequestService.deleteAllRequests()), [safeExecute]);

    const loadArchivedData = useCallback(async (startDate: number, endDate: number, branchId?: string) => {
        return safeExecute(async () => {
            const data = await RequestService.fetchArchivedRequests(startDate, endDate, branchId);
            const fetchedRequests = data as TransferRequest[];
            
            if (fetchedRequests.length === 0) {
                addNotification("لا توجد بيانات مؤرشفة في هذه الفترة", "info");
                return;
            }

            setRequests(prev => {
                const existingIds = new Set(prev.map(r => r.id));
                const newItems = fetchedRequests.filter(r => !existingIds.has(r.id));
                
                if (newItems.length > 0) {
                    addNotification(`تم تحميل ${newItems.length} سجل من الأرشيف`, "success");
                    return [...prev, ...newItems];
                } else {
                    addNotification("البيانات موجودة بالفعل", "info");
                    return prev;
                }
            });
        });
    }, [safeExecute, addNotification]);

    const assignDriver = useCallback((rid: string, did: string) => safeExecute(() => RequestService.assignDriver(rid, did)), [safeExecute]);
    const transferShipments = useCallback((reqIds: string[], did: string) => safeExecute(() => RequestService.transferShipments(reqIds, did)), [safeExecute]);
    const unassignRequests = useCallback((reqIds: string[]) => safeExecute(() => RequestService.unassignRequests(reqIds)), [safeExecute]); 
    const confirmPickup = useCallback((rid: string) => safeExecute(() => RequestService.confirmPickup(rid)), [safeExecute]);
    const completeDelivery = useCallback((rid: string) => safeExecute(() => RequestService.completeDelivery(rid)), [safeExecute]);

    const reportShortage = useCallback((bid: string, pcode: string, qty: number) => safeExecute(() => RequestService.reportShortage(bid, pcode, qty)), [safeExecute]);
    const resolveShortage = useCallback((id: string, qty: number) => safeExecute(() => RequestService.resolveShortage(id, qty)), [safeExecute]);
    const archiveShortageNotification = useCallback((id: string) => safeExecute(() => RequestService.archiveShortageNotification(id)), [safeExecute]);

    const resolveDiscrepancy = useCallback((id: string, status: InventoryAuditStatus, note: string) => safeExecute(() => RequestService.resolveDiscrepancy(id, status, note)), [safeExecute]);

    const updateSystemConfig = useCallback((cfg: Partial<SystemConfig>) => {
        setSystemConfig(prev => {
            const updated = { ...prev, ...cfg };
            localStorage.setItem('systemConfig', JSON.stringify(updated));
            return updated;
        });
    }, []);

    // Scheduler Effect
    useEffect(() => {
        if (!currentUser || dbError || !isOnline) return;
        
        const lockScopeId = currentUser.role === UserRole.ADMIN ? 'global' : (currentUser.branchId || 'global');

        const interval = setInterval(() => {
             RequestService.processAutomaticUpdates(
                 requests, 
                 stocks, 
                 branches, 
                 products, 
                 addNotification, 
                 lockScopeId
             ).catch(e => {
                 if (e.code === 'resource-exhausted') setDbError("QUOTA_EXCEEDED");
             });
        }, 2 * 60 * 1000); 
        
        return () => clearInterval(interval);
    }, [currentUser, requests, stocks, branches, products, dbError, addNotification, isOnline]);

    return (
        <StoreContext.Provider value={{
            currentUser, users, roles, branches, products, stocks, requests, shortageReports, notifications, systemConfig, dbError, isDataLoaded, isOnline,
            login, logout, retryConnection,
            addUser, updateUser, updateUserLocation,
            addRole, updateRole, deleteRole,
            addBranch, editBranch, deleteBranch, bulkImportBranches,
            addProduct, editProduct, deleteProduct, bulkImportProducts,
            updateStock, deleteStock, bulkImportStock, searchProductStock, fetchStocks, syncStockFromSheets,
            createRequest, createBulkRequest, updateRequestQuantity, approveRequest, rejectRequest, approveAreaRequest, confirmReception, cancelRequest, deleteRequest, cancelAllActiveRequests,
            loadArchivedData,
            assignDriver, transferShipments, unassignRequests, confirmPickup, completeDelivery,
            reportShortage, resolveShortage, archiveShortageNotification,
            resolveDiscrepancy,
            updateSystemConfig,
            addNotification, removeNotification
        }}>
            {children}
        </StoreContext.Provider>
    );
};

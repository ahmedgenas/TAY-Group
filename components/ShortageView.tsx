
import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { AlertTriangle, CheckCircle, PackageSearch, HelpCircle, X } from 'lucide-react';

const ShortageView: React.FC = () => {
  const { shortageReports, branches, products, resolveShortage } = useStore();

  const openReports = shortageReports.filter(r => r.status === 'OPEN');
  const resolvedReports = shortageReports.filter(r => r.status === 'RESOLVED');

  // Local state to track input quantities for resolution
  const [resolveQuantities, setResolveQuantities] = useState<{[key:string]: string}>({});
  
  // Custom Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<{id: string, qty: number} | null>(null);

  const handleQuantityChange = (id: string, value: string) => {
      setResolveQuantities(prev => ({ ...prev, [id]: value }));
  };

  const initiateResolve = (repId: string, originalQty: number) => {
      // Get value from state, default to original quantity string if undefined or empty
      const val = resolveQuantities[repId] !== undefined && resolveQuantities[repId] !== '' 
          ? resolveQuantities[repId] 
          : String(originalQty);
      
      const qty = parseInt(val);

      if (isNaN(qty) || qty <= 0) {
          alert('الرجاء إدخال كمية صحيحة (أرقام فقط أكبر من صفر)');
          return;
      }

      // Open custom modal instead of window.confirm
      setConfirmModal({ id: repId, qty });
  };

  const confirmResolve = () => {
      if (confirmModal) {
          resolveShortage(confirmModal.id, confirmModal.qty);
          // Cleanup local state for this item
          setResolveQuantities(prev => {
              const next = { ...prev };
              delete next[confirmModal.id];
              return next;
          });
          setConfirmModal(null);
      }
  };

  return (
    <div className="space-y-6">
      <div className="bg-red-50 border-r-4 border-red-600 p-6 rounded-lg shadow-sm mb-6 animate-fade-in">
        <h2 className="text-2xl font-bold text-red-900 flex items-center gap-2">
           <PackageSearch size={28} />
           إدارة النواقص (الأصناف غير المتوفرة)
        </h2>
        <p className="text-red-700 mt-2">
           القائمة أدناه تحتوي على الأصناف التي طلبها الفروع ولم يتم العثور على أي رصيد لها في كامل شبكة الفروع.
        </p>
      </div>

      <div className="grid lg:grid-cols-1 gap-6">
          {/* Active Shortages */}
          <div className="bg-white rounded-lg shadow-md overflow-hidden border-t-4 border-red-500">
            <h3 className="p-4 font-bold text-lg bg-gray-50 border-b flex justify-between items-center text-black">
                <span>النواقص الحالية (مطلوب توفيرها)</span>
                <span className="bg-red-100 text-red-800 text-xs px-3 py-1 rounded-full">{openReports.length}</span>
            </h3>
            <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                <thead className="bg-gray-100 text-black font-bold">
                    <tr>
                    <th className="p-4">التاريخ</th>
                    <th className="p-4">الفرع الطالب</th>
                    <th className="p-4">الصنف</th>
                    <th className="p-4">الكمية المطلوبة</th>
                    <th className="p-4 w-48">الكمية الموفرة</th>
                    <th className="p-4">إجراءات</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {openReports.length === 0 ? (
                    <tr>
                        <td colSpan={6} className="p-12 text-center text-gray-500 font-medium">
                            <CheckCircle size={48} className="mx-auto mb-2 text-green-300" />
                            لا يوجد نواقص مسجلة حالياً
                        </td>
                    </tr>
                    ) : (
                    openReports.sort((a,b) => b.createdAt - a.createdAt).map(rep => (
                        <tr key={rep.id} className="hover:bg-red-50 transition">
                        <td className="p-4 text-gray-700 font-mono">
                            {new Date(rep.createdAt).toLocaleDateString('ar-EG')} 
                            <span className="text-xs text-gray-500 block">{new Date(rep.createdAt).toLocaleTimeString('ar-EG')}</span>
                        </td>
                        <td className="p-4 font-bold text-black">
                            {branches.find(b => b.id === rep.requesterBranchId)?.name}
                        </td>
                        <td className="p-4 font-bold text-gray-900">
                            {products.find(p => p.code === rep.productCode)?.name}
                            <span className="block text-xs font-mono text-gray-500">{rep.productCode}</span>
                        </td>
                        <td className="p-4 text-red-600 font-bold text-lg">{rep.requestedQuantity}</td>
                        <td className="p-4">
                            <input 
                                type="number" 
                                min="1"
                                className="w-full p-2 border border-gray-300 rounded font-bold text-center outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500 transition-colors text-black"
                                placeholder={rep.requestedQuantity.toString()}
                                value={resolveQuantities[rep.id] !== undefined ? resolveQuantities[rep.id] : ''}
                                onChange={(e) => handleQuantityChange(rep.id, e.target.value)}
                            />
                        </td>
                        <td className="p-4">
                            <button 
                                onClick={() => initiateResolve(rep.id, rep.requestedQuantity)}
                                className="bg-green-600 text-white px-4 py-2 rounded-lg font-bold hover:bg-green-700 active:bg-green-800 transition flex items-center gap-2 text-xs shadow-sm w-full justify-center"
                            >
                                <CheckCircle size={14} />
                                تأكيد التوفير
                            </button>
                        </td>
                        </tr>
                    ))
                    )}
                </tbody>
                </table>
            </div>
          </div>

          {/* Resolved History */}
          <div className="bg-white rounded-lg shadow-md overflow-hidden border-t-4 border-gray-300 opacity-90">
            <h3 className="p-4 font-bold text-lg bg-gray-50 border-b flex justify-between items-center text-black">
                <span>سجل النواقص التي تم حلها</span>
                <span className="bg-green-100 text-green-800 text-xs px-3 py-1 rounded-full">{resolvedReports.length}</span>
            </h3>
             <div className="overflow-x-auto max-h-80 custom-scrollbar">
                <table className="w-full text-right text-sm text-gray-700">
                <thead className="bg-gray-100 font-bold">
                    <tr>
                    <th className="p-4">تاريخ الحل</th>
                    <th className="p-4">الفرع</th>
                    <th className="p-4">الصنف</th>
                    <th className="p-4">المطلوب / الموفر</th>
                    <th className="p-4">الحالة</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {resolvedReports.length === 0 ? (
                        <tr>
                            <td colSpan={5} className="p-8 text-center text-gray-400">السجل فارغ</td>
                        </tr>
                    ) : (
                        resolvedReports.sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0)).map(rep => (
                            <tr key={rep.id} className="hover:bg-gray-50">
                            <td className="p-4 text-xs font-mono">{rep.resolvedAt ? new Date(rep.resolvedAt).toLocaleDateString('ar-EG') : '-'}</td>
                            <td className="p-4">{branches.find(b => b.id === rep.requesterBranchId)?.name}</td>
                            <td className="p-4 font-bold">{products.find(p => p.code === rep.productCode)?.name}</td>
                            <td className="p-4 font-mono">
                                <span className="text-red-600 line-through text-xs mr-2">{rep.requestedQuantity}</span>
                                <span className="text-green-600 font-bold text-lg">{rep.providedQuantity || '-'}</span>
                            </td>
                            <td className="p-4"><span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded font-bold flex items-center gap-1 w-fit"><CheckCircle size={12}/> تم الحل</span></td>
                            </tr>
                        ))
                    )}
                </tbody>
                </table>
             </div>
          </div>
      </div>

      {/* Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full border-t-8 border-green-500 transform transition-all scale-100">
                <div className="flex flex-col items-center text-center mb-6">
                    <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center text-green-600 mb-4">
                        <HelpCircle size={32} />
                    </div>
                    <h3 className="text-xl font-bold text-gray-900 mb-2">تأكيد توفير الصنف</h3>
                    <p className="text-gray-600 text-sm leading-relaxed">
                        هل أنت متأكد من توفير كمية <strong className="text-green-600 text-lg">{confirmModal.qty}</strong> من هذا الصنف؟<br/>
                        سيتم إشعار الفرع الطالب لإعادة الطلب من المخزن.
                    </p>
                </div>
                <div className="flex gap-3">
                    <button 
                        onClick={confirmResolve}
                        className="flex-1 bg-green-600 text-white py-3 rounded-lg font-bold hover:bg-green-700 transition shadow-lg hover:shadow-green-200"
                    >
                        نعم، تأكيد
                    </button>
                    <button 
                        onClick={() => setConfirmModal(null)}
                        className="flex-1 bg-gray-100 text-gray-800 py-3 rounded-lg font-bold hover:bg-gray-200 transition"
                    >
                        إلغاء
                    </button>
                </div>
            </div>
        </div>
      )}
    </div>
  );
};

export default ShortageView;

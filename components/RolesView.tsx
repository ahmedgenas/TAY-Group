import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Role, UserRole } from '../types';
import { Shield, Plus, Edit2, Trash2, Check, X, Lock } from 'lucide-react';

const AVAILABLE_PERMISSIONS = [
    { id: 'all', label: 'صلاحيات كاملة' },
    { id: 'users.view', label: 'عرض المستخدمين' },
    { id: 'users.manage', label: 'إدارة المستخدمين' },
    { id: 'roles.manage', label: 'إدارة الصلاحيات' },
    { id: 'branches.view', label: 'عرض الفروع' },
    { id: 'branches.manage', label: 'إدارة الفروع' },
    { id: 'products.view', label: 'عرض المنتجات' },
    { id: 'products.manage', label: 'إدارة المنتجات' },
    { id: 'stock.view', label: 'عرض المخزون' },
    { id: 'stock.manage', label: 'إدارة المخزون' },
    { id: 'requests.view', label: 'عرض الطلبات' },
    { id: 'requests.create', label: 'إنشاء طلبات' },
    { id: 'requests.approve', label: 'الموافقة على الطلبات' },
    { id: 'reports.view', label: 'عرض التقارير' },
    { id: 'settings.manage', label: 'إدارة الإعدادات' },
];

const RolesView: React.FC = () => {
    const { roles, addRole, updateRole, deleteRole, addNotification } = useStore();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingRole, setEditingRole] = useState<Role | null>(null);
    const [formData, setFormData] = useState<Partial<Role>>({
        name: '',
        baseRole: UserRole.BRANCH_MANAGER,
        permissions: [],
        description: ''
    });

    const handleOpenModal = (role?: Role) => {
        if (role) {
            setEditingRole(role);
            setFormData(role);
        } else {
            setEditingRole(null);
            setFormData({
                name: '',
                baseRole: UserRole.BRANCH_MANAGER,
                permissions: [],
                description: ''
            });
        }
        setIsModalOpen(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name) {
            addNotification("يرجى إدخال اسم الدور", "error");
            return;
        }

        try {
            if (editingRole) {
                await updateRole(editingRole.id, formData);
                addNotification("تم تحديث الدور بنجاح", "success");
            } else {
                await addRole(formData as Role);
                addNotification("تم إضافة الدور بنجاح", "success");
            }
            setIsModalOpen(false);
        } catch (error) {
            console.error(error);
            addNotification("حدث خطأ أثناء الحفظ", "error");
        }
    };

    const handleDelete = async (id: string) => {
        if (window.confirm("هل أنت متأكد من حذف هذا الدور؟")) {
            try {
                await deleteRole(id);
                addNotification("تم حذف الدور بنجاح", "success");
            } catch (error) {
                addNotification("حدث خطأ أثناء الحذف", "error");
            }
        }
    };

    const togglePermission = (permId: string) => {
        setFormData(prev => {
            const current = prev.permissions || [];
            if (current.includes(permId)) {
                return { ...prev, permissions: current.filter(p => p !== permId) };
            } else {
                return { ...prev, permissions: [...current, permId] };
            }
        });
    };

    return (
        <div className="animate-fade-in space-y-6">
            <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <div>
                    <h2 className="text-2xl font-black text-slate-800 flex items-center gap-2">
                        <Shield className="text-orange-500" /> إدارة الصلاحيات والأدوار
                    </h2>
                    <p className="text-slate-500 text-sm mt-1">إنشاء وتعديل أدوار المستخدمين وتحديد صلاحياتهم</p>
                </div>
                <button onClick={() => handleOpenModal()} className="bg-orange-600 text-white px-6 py-3 rounded-xl font-bold shadow-lg hover:bg-orange-700 transition flex items-center gap-2">
                    <Plus size={20} /> دور جديد
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {roles.map(role => (
                    <div key={role.id} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 hover:shadow-md transition relative overflow-hidden group">
                        {role.isSystem && <div className="absolute top-0 left-0 bg-slate-100 text-slate-500 text-[10px] font-black px-2 py-1 rounded-br-lg flex items-center gap-1"><Lock size={10}/> نظام</div>}
                        <div className="flex justify-between items-start mb-4">
                            <div>
                                <h3 className="font-bold text-lg text-slate-900">{role.name}</h3>
                                <span className="text-xs text-slate-500 bg-slate-50 px-2 py-1 rounded mt-1 inline-block">Base: {role.baseRole}</span>
                            </div>
                            <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button onClick={() => handleOpenModal(role)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"><Edit2 size={16}/></button>
                                {!role.isSystem && <button onClick={() => handleDelete(role.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 size={16}/></button>}
                            </div>
                        </div>
                        <p className="text-sm text-slate-600 mb-4 min-h-[40px]">{role.description || 'لا يوجد وصف'}</p>
                        <div className="border-t border-slate-100 pt-4">
                            <h4 className="text-xs font-bold text-slate-400 mb-2">الصلاحيات ({role.permissions.length})</h4>
                            <div className="flex flex-wrap gap-1">
                                {role.permissions.slice(0, 5).map(p => (
                                    <span key={p} className="text-[10px] bg-blue-50 text-blue-700 px-2 py-1 rounded border border-blue-100">{AVAILABLE_PERMISSIONS.find(ap => ap.id === p)?.label || p}</span>
                                ))}
                                {role.permissions.length > 5 && <span className="text-[10px] bg-slate-50 text-slate-500 px-2 py-1 rounded">+{role.permissions.length - 5}</span>}
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center backdrop-blur-sm p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                        <div className="p-6 border-b border-slate-100 flex justify-between items-center sticky top-0 bg-white z-10">
                            <h3 className="text-xl font-black text-slate-900">{editingRole ? 'تعديل الدور' : 'إضافة دور جديد'}</h3>
                            <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-red-500"><X size={24}/></button>
                        </div>
                        <form onSubmit={handleSave} className="p-6 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-1">اسم الدور</label>
                                    <input type="text" required className="w-full p-3 border rounded-xl outline-none focus:ring-2 focus:ring-orange-500" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-1">الدور الأساسي (للنظام)</label>
                                    <select className="w-full p-3 border rounded-xl outline-none focus:ring-2 focus:ring-orange-500" value={formData.baseRole} onChange={e => setFormData({...formData, baseRole: e.target.value as UserRole})}>
                                        {Object.values(UserRole).map(role => (
                                            <option key={role} value={role}>{role}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">الوصف</label>
                                <textarea className="w-full p-3 border rounded-xl outline-none focus:ring-2 focus:ring-orange-500" rows={3} value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})}></textarea>
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-2">الصلاحيات</label>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                    {AVAILABLE_PERMISSIONS.map(perm => (
                                        <label key={perm.id} className={`flex items-center gap-2 p-3 rounded-xl border cursor-pointer transition ${formData.permissions?.includes(perm.id) ? 'bg-orange-50 border-orange-200' : 'bg-white border-slate-200 hover:bg-slate-50'}`}>
                                            <div className={`w-5 h-5 rounded border flex items-center justify-center ${formData.permissions?.includes(perm.id) ? 'bg-orange-500 border-orange-500 text-white' : 'border-slate-300'}`}>
                                                {formData.permissions?.includes(perm.id) && <Check size={14}/>}
                                            </div>
                                            <input type="checkbox" className="hidden" checked={formData.permissions?.includes(perm.id)} onChange={() => togglePermission(perm.id)} />
                                            <span className="text-xs font-bold text-slate-700">{perm.label}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                            <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
                                <button type="button" onClick={() => setIsModalOpen(false)} className="px-6 py-3 rounded-xl font-bold text-slate-600 hover:bg-slate-100">إلغاء</button>
                                <button type="submit" className="px-6 py-3 rounded-xl font-bold text-white bg-orange-600 hover:bg-orange-700 shadow-lg">حفظ التغييرات</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default RolesView;

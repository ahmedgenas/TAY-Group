
import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Key, User as UserIcon, AlertCircle, Wifi, WifiOff, XCircle, RefreshCw, Loader2 } from 'lucide-react';

const Login: React.FC = () => {
  const { login, dbError, retryConnection, isDataLoaded, users, isOnline } = useStore();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  // It is considered "loading" if the data fetch hasn't completed AND there is no fatal DB error yet.
  const isLoadingData = !isDataLoaded && !dbError;

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(''); 
    
    if (isLoadingData) {
        setLoginError('جاري تحميل بيانات النظام... يرجى الانتظار لحظة.');
        return;
    }

    if (dbError) {
        setLoginError('تعذر الاتصال بقاعدة البيانات. يرجى التحقق من الإنترنت أو إعدادات النظام.');
        return;
    }

    if (username) {
      const success = login(username, password);
      if (!success) {
        // Specific feedback for fresh install vs wrong password
        if (users.length === 0) {
             setLoginError(' الاتصال بقاعدة البيانات بطئ برجاء الانتظار');
        } else {
             setLoginError('بيانات الدخول غير صحيحة. يرجى التأكد من اسم المستخدم وكلمة المرور.');
        }
      }
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-400 to-red-500 p-4 relative overflow-hidden">
      {/* Background patterns */}
      <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none">
        <div className="absolute top-[-10%] right-[-10%] w-[50%] h-[50%] bg-white rounded-full blur-3xl"></div>
        <div className="absolute bottom-[-10%] left-[-10%] w-[50%] h-[50%] bg-black rounded-full blur-3xl"></div>
      </div>

      <div className="bg-white p-8 rounded-2xl shadow-2xl w-full max-w-md animate-fade-in-up relative z-10">
        
        {/* Connection Status Indicator - Enhanced */}
        <div className={`absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 rounded-full border shadow-sm transition-all duration-300 ${
          dbError 
            ? 'bg-red-50 border-red-200 text-red-700' 
            : (!isOnline 
                ? 'bg-slate-100 border-slate-300 text-slate-500'
                : (isLoadingData ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'))
        }`}>
          <div className="relative flex h-2 w-2">
            {(!dbError && isOnline && !isLoadingData) && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>}
            <span className={`relative inline-flex rounded-full h-2 w-2 ${
                dbError ? 'bg-red-500' : !isOnline ? 'bg-slate-400' : (isLoadingData ? 'bg-blue-500' : 'bg-emerald-500')
            }`}></span>
          </div>
          <span className="text-[10px] font-black uppercase tracking-tight">
            {dbError ? 'خطأ نظام' : (!isOnline ? 'وضع غير متصل' : (isLoadingData ? 'جاري الاتصال...' : 'متصل بالشبكة'))}
          </span>
        </div>

        <div className="text-center mb-8 mt-4">
          <h1 className="text-4xl font-black text-orange-600 mb-2 tracking-wider">TAY GROUP</h1>
          <p className="text-gray-500 font-bold">نظام إدارة التبادلات الذكي</p>
        </div>

        {/* Global Database Error Alert */}
        {dbError && (
          <div className="mb-6 bg-red-50 border-l-4 border-red-500 p-4 rounded-r-lg shadow-sm animate-pulse">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <AlertCircle size={24} className="text-red-600" />
                <div>
                  <h3 className="text-red-900 font-black text-sm">عذراً، الخدمة غير متاحة حالياً</h3>
                  <p className="text-red-700 text-xs font-bold mt-1">
                    {dbError === 'QUOTA_EXCEEDED' ? 'تم تجاوز حد الاستخدام المسموح به.' : 'خطأ في الاتصال بقاعدة البيانات.'}
                  </p>
                </div>
              </div>
              <button 
                onClick={retryConnection}
                className="mt-2 w-full flex items-center justify-center gap-2 bg-red-100 hover:bg-red-200 text-red-800 text-xs font-bold py-2 rounded transition-colors"
              >
                <RefreshCw size={14} /> محاولة إعادة الاتصال
              </button>
            </div>
          </div>
        )}

        {/* Incorrect Password Alert */}
        {loginError && (
          <div className="mb-6 bg-red-50 border border-red-200 p-3 rounded-xl flex items-start gap-3 animate-shake">
             <XCircle size={20} className="text-red-600 shrink-0 mt-0.5" />
             <div>
                <p className="text-red-800 text-xs font-black">{loginError}</p>
             </div>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-6">
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2 flex items-center gap-2">
                <UserIcon size={16} className="text-orange-500" /> اسم المستخدم
            </label>
            <input
              type="text"
              required
              className={`w-full p-3 border rounded-lg focus:ring-2 outline-none bg-white text-left text-black font-mono font-bold transition-all ${loginError ? 'border-red-300 focus:ring-red-200' : 'border-orange-200 focus:ring-orange-500'}`}
              placeholder="username"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setLoginError(''); }}
              disabled={isLoadingData}
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2 flex items-center gap-2">
                <Key size={16} className="text-orange-500" /> كلمة المرور
            </label>
            <input
              type="password"
              required
              className={`w-full p-3 border rounded-lg focus:ring-2 outline-none bg-white text-left text-black font-bold transition-all ${loginError ? 'border-red-300 focus:ring-red-200' : 'border-orange-200 focus:ring-orange-500'}`}
              placeholder="••••••"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setLoginError(''); }}
              disabled={isLoadingData}
            />
          </div>

          <button
            type="submit"
            disabled={!!dbError || isLoadingData}
            className={`w-full py-4 rounded-xl font-black transition shadow-lg transform hover:-translate-y-0.5 flex items-center justify-center gap-2 ${
              dbError || isLoadingData
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed' 
                : 'bg-orange-500 text-black hover:bg-orange-600'
            }`}
          >
            {isLoadingData ? <Loader2 size={20} className="animate-spin"/> : null}
            {isLoadingData ? 'جاري التحميل...' : 'تسجيل الدخول'}
          </button>
        </form>

        <div className="mt-8 text-center text-[10px] text-gray-400 font-bold uppercase tracking-widest opacity-60">
          v1.9.4 - TAY GROUP Exchange System
        </div>
      </div>

      <style>{`
        @keyframes fade-in-up {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in-up {
          animation: fade-in-up 0.5s ease-out forwards;
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-5px); }
          75% { transform: translateX(5px); }
        }
        .animate-shake {
          animation: shake 0.3s ease-in-out;
        }
      `}</style>
    </div>
  );
};

export default Login;

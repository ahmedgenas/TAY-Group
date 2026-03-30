import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { RequestStatus } from '../types';

interface OperationsAnalysisProps {
  data: any[];
}

const COLORS = {
  COMPLETED: '#3ecf8e',
  DELIVERED: '#4f9eff',
  REJECTED: '#ff5c5c',
  EXPIRED: '#ffb547',
  CANCELLED: '#8b90a8',
  PENDING: '#a78bfa',
  AWAITING_AREA_APPROVAL: '#a78bfa'
};

export const OperationsAnalysis: React.FC<OperationsAnalysisProps> = ({ data }) => {
  const analysis = useMemo(() => {
    const total = data.length;
    let completed = 0, delivered = 0, rejected = 0, expired = 0, cancelled = 0, pending = 0;
    const rejectReasons: Record<string, number> = {};
    const items: Record<string, { total: number, completed: number, rejected: number, expired: number, delivered: number }> = {};
    const branches: Record<string, { total: number, completed: number, rejected: number, expired: number, cancelled: number, delivered: number, qtyOut: number, responseMins: number[], confirmMins: number[] }> = {};
    const suppliers: Record<string, number> = {};

    data.forEach(r => {
      const status = r.status;
      if (status === RequestStatus.COMPLETED) completed++;
      else if (status === RequestStatus.DELIVERED) delivered++;
      else if (status === RequestStatus.REJECTED) rejected++;
      else if (status === RequestStatus.EXPIRED) expired++;
      else if (status === RequestStatus.CANCELLED) cancelled++;
      else pending++;

      if (status === RequestStatus.REJECTED) {
        const reason = r.rejectionReason && r.rejectionReason !== '-' ? r.rejectionReason : 'غير محدد';
        rejectReasons[reason] = (rejectReasons[reason] || 0) + 1;
      }

      const item = r.productName;
      if (item) {
        if (!items[item]) items[item] = { total: 0, completed: 0, rejected: 0, expired: 0, delivered: 0 };
        items[item].total++;
        if (status === RequestStatus.COMPLETED) items[item].completed++;
        if (status === RequestStatus.REJECTED) items[item].rejected++;
        if (status === RequestStatus.EXPIRED) items[item].expired++;
        if (status === RequestStatus.DELIVERED) items[item].delivered++;
      }

      const branch = r.targetName;
      if (branch) {
        if (!branches[branch]) branches[branch] = { total: 0, completed: 0, rejected: 0, expired: 0, cancelled: 0, delivered: 0, qtyOut: 0, responseMins: [], confirmMins: [] };
        branches[branch].total++;
        if (status === RequestStatus.COMPLETED) branches[branch].completed++;
        if (status === RequestStatus.REJECTED) branches[branch].rejected++;
        if (status === RequestStatus.EXPIRED) branches[branch].expired++;
        if (status === RequestStatus.CANCELLED) branches[branch].cancelled++;
        if (status === RequestStatus.DELIVERED) branches[branch].delivered++;

        const qtyOut = parseFloat(r.issuedQty);
        if (!isNaN(qtyOut)) branches[branch].qtyOut += qtyOut;

        if (r._rawCreatedAt && r._rawRespondedAt && r._rawRespondedAt > r._rawCreatedAt) {
          const diff = (r._rawRespondedAt - r._rawCreatedAt) / 60000;
          if (diff >= 0 && diff < 1440) branches[branch].responseMins.push(diff);
        }

        if (r._rawExpiresAt && r._rawCompletedAt && r._rawCompletedAt > r._rawExpiresAt) {
          // Wait, the HTML logic was tEnd and tConfirm.
          // tEnd is expiresTime, tConfirm is confirmTime.
          // Actually, confirm time is completedAt.
          // The HTML code: t3 = parseTime(r[C.tEnd]); t4 = parseTime(r[C.tConfirm]);
          // Wait, tEnd in HTML was 'انتهاء' which is expiresAt. But confirm time is from completedAt.
          // Let's use respondedAt and completedAt for confirm time (time from response to confirm).
          // The HTML logic used tEnd and tConfirm, but tEnd is expireTime. Maybe it meant time from request to confirm?
          // Let's use _rawRespondedAt and _rawCompletedAt for confirm time.
        }
        
        // Let's calculate confirm time as time from respondedAt to completedAt
        if (r._rawRespondedAt && r._rawCompletedAt && r._rawCompletedAt > r._rawRespondedAt) {
           const diff = (r._rawCompletedAt - r._rawRespondedAt) / 60000;
           if (diff >= 0 && diff < 50000) branches[branch].confirmMins.push(diff);
        }
      }

      const supplier = r.sourceName;
      if (supplier) {
        suppliers[supplier] = (suppliers[supplier] || 0) + 1;
      }
    });

    const arrived = completed + delivered;
    const notArrived = rejected + expired + cancelled;

    const statusData = [
      { name: 'مكتمل', value: completed, color: COLORS.COMPLETED },
      { name: 'موصّل', value: delivered, color: COLORS.DELIVERED },
      { name: 'مرفوض', value: rejected, color: COLORS.REJECTED },
      { name: 'منتهي', value: expired, color: COLORS.EXPIRED },
      { name: 'ملغي', value: cancelled, color: COLORS.CANCELLED },
      { name: 'معلّق', value: pending, color: COLORS.PENDING }
    ].filter(d => d.value > 0);

    const rejectData = Object.entries(rejectReasons)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    const topItems = Object.entries(items)
      .map(([name, stats]) => ({ name, ...stats, compRate: stats.total ? Math.round((stats.completed / stats.total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 20);

    const branchStats = Object.entries(branches)
      .map(([name, stats]) => {
        const avgResp = stats.responseMins.length ? stats.responseMins.reduce((a, b) => a + b, 0) / stats.responseMins.length : null;
        const avgConf = stats.confirmMins.length ? stats.confirmMins.reduce((a, b) => a + b, 0) / stats.confirmMins.length : null;
        return {
          name,
          ...stats,
          compRate: stats.total ? Math.round((stats.completed / stats.total) * 1000) / 10 : 0,
          rejRate: stats.total ? Math.round((stats.rejected / stats.total) * 1000) / 10 : 0,
          avgResp,
          avgConfHrs: avgConf !== null ? avgConf / 60 : null
        };
      })
      .sort((a, b) => b.total - a.total);

    const supplierData = Object.entries(suppliers)
      .map(([name, value]) => ({ name: name.replace(/\(.*?\)/g, '').trim(), value }))
      .sort((a, b) => b.value - a.value);

    return { total, arrived, notArrived, rejected, expired, pending, statusData, rejectData, topItems, branchStats, supplierData };
  }, [data]);

  const pct = (a: number, b: number) => b ? Math.round((a / b) * 1000) / 10 : 0;
  const numFmt = (n: number) => Number(n).toLocaleString('ar-EG');
  const fmt = (n: number | null, dec = 1) => n === null ? '-' : n.toFixed(dec);

  const badgeClass = (rate: number) => {
    if (rate >= 60) return 'bg-green-100 text-green-700';
    if (rate >= 50) return 'bg-amber-100 text-amber-700';
    return 'bg-red-100 text-red-700';
  };

  const timeBadge = (min: number | null) => {
    if (min === null) return <span className="bg-blue-100 text-blue-700 px-2 py-1 rounded-full text-[10px] font-bold">-</span>;
    if (min < 15) return <span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-[10px] font-bold">{fmt(min)} د</span>;
    if (min < 30) return <span className="bg-amber-100 text-amber-700 px-2 py-1 rounded-full text-[10px] font-bold">{fmt(min)} د</span>;
    return <span className="bg-red-100 text-red-700 px-2 py-1 rounded-full text-[10px] font-bold">{fmt(min)} د</span>;
  };

  const confirmBadge = (hrs: number | null) => {
    if (hrs === null) return <span className="bg-blue-100 text-blue-700 px-2 py-1 rounded-full text-[10px] font-bold">-</span>;
    if (hrs < 8) return <span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-[10px] font-bold">{fmt(hrs)} س</span>;
    if (hrs < 24) return <span className="bg-amber-100 text-amber-700 px-2 py-1 rounded-full text-[10px] font-bold">{fmt(hrs)} س</span>;
    return <span className="bg-red-100 text-red-700 px-2 py-1 rounded-full text-[10px] font-bold">{fmt(hrs)} س</span>;
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
          <div className="text-[11px] text-slate-500 font-bold mb-2">إجمالي الطلبات</div>
          <div className="text-2xl font-black text-blue-600 mb-1">{numFmt(analysis.total)}</div>
          <div className="text-[10px] text-slate-400">جميع الحالات</div>
          <div className="absolute top-0 left-0 w-16 h-16 bg-blue-500 opacity-10 rounded-br-full"></div>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
          <div className="text-[11px] text-slate-500 font-bold mb-2">وصل ✔</div>
          <div className="text-2xl font-black text-green-500 mb-1">{numFmt(analysis.arrived)}</div>
          <div className="text-[10px] text-slate-400">{pct(analysis.arrived, analysis.total)}% من الإجمالي</div>
          <div className="absolute top-0 left-0 w-16 h-16 bg-green-500 opacity-10 rounded-br-full"></div>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
          <div className="text-[11px] text-slate-500 font-bold mb-2">لم يصل ✖</div>
          <div className="text-2xl font-black text-red-500 mb-1">{numFmt(analysis.notArrived)}</div>
          <div className="text-[10px] text-slate-400">{pct(analysis.notArrived, analysis.total)}% من الإجمالي</div>
          <div className="absolute top-0 left-0 w-16 h-16 bg-red-500 opacity-10 rounded-br-full"></div>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
          <div className="text-[11px] text-slate-500 font-bold mb-2">مرفوضة REJECTED</div>
          <div className="text-2xl font-black text-amber-500 mb-1">{numFmt(analysis.rejected)}</div>
          <div className="text-[10px] text-slate-400">{pct(analysis.rejected, analysis.total)}%</div>
          <div className="absolute top-0 left-0 w-16 h-16 bg-amber-500 opacity-10 rounded-br-full"></div>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
          <div className="text-[11px] text-slate-500 font-bold mb-2">منتهية EXPIRED</div>
          <div className="text-2xl font-black text-amber-500 mb-1">{numFmt(analysis.expired)}</div>
          <div className="text-[10px] text-slate-400">{pct(analysis.expired, analysis.total)}%</div>
          <div className="absolute top-0 left-0 w-16 h-16 bg-amber-500 opacity-10 rounded-br-full"></div>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 relative overflow-hidden">
          <div className="text-[11px] text-slate-500 font-bold mb-2">معلّقة PENDING</div>
          <div className="text-2xl font-black text-purple-500 mb-1">{numFmt(analysis.pending)}</div>
          <div className="text-[10px] text-slate-400">{pct(analysis.pending, analysis.total)}%</div>
          <div className="absolute top-0 left-0 w-16 h-16 bg-purple-500 opacity-10 rounded-br-full"></div>
        </div>
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
            <span>توزيع الحالات</span>
            <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Status</span>
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={analysis.statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5}>
                  {analysis.statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
            <span>أسباب الرفض</span>
            <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Rejection Reasons</span>
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analysis.rejectData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#ff5c5c" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Items */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
          <span>أكثر 15 صنف طلباً</span>
          <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Top Items</span>
        </h3>
        <div className="space-y-3">
          {analysis.topItems.slice(0, 15).map((item, idx) => {
            const maxItem = analysis.topItems[0]?.total || 1;
            const w = Math.round((item.total / maxItem) * 100);
            const color = item.compRate >= 60 ? 'bg-green-500' : item.compRate >= 30 ? 'bg-amber-500' : 'bg-red-500';
            return (
              <div key={idx} className="flex items-center gap-3">
                <div className="text-[11px] text-slate-600 w-48 truncate font-bold" title={item.name}>{item.name}</div>
                <div className="flex-1 bg-slate-100 rounded-full h-4 overflow-hidden">
                  <div className={`h-full ${color} opacity-80 transition-all`} style={{ width: `${w}%` }}></div>
                </div>
                <div className="text-[11px] text-slate-500 w-8 text-left">{item.total}</div>
                <div className={`text-[10px] px-2 py-0.5 rounded-full font-bold w-12 text-center ${badgeClass(item.compRate)}`}>{item.compRate}%</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Branch Performance Table */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
          <span>أداء الفروع التفصيلي</span>
          <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Branch Performance</span>
        </h3>
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-right text-sm min-w-[1000px]">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b">
              <tr>
                <th className="p-3">الفرع</th>
                <th className="p-3">إجمالي الطلبات</th>
                <th className="p-3">مكتمل</th>
                <th className="p-3">مرفوض</th>
                <th className="p-3">منتهي الصلاحية</th>
                <th className="p-3">ملغي</th>
                <th className="p-3">موصّل</th>
                <th className="p-3">معدل الإتمام</th>
                <th className="p-3">معدل الرفض</th>
                <th className="p-3">الكمية المصروفة</th>
                <th className="p-3">وقت رد المورد</th>
                <th className="p-3">وقت التأكيد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analysis.branchStats.map((b, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-800">{b.name}</td>
                  <td className="p-3">{numFmt(b.total)}</td>
                  <td className="p-3">{numFmt(b.completed)}</td>
                  <td className="p-3">{numFmt(b.rejected)}</td>
                  <td className="p-3">{numFmt(b.expired)}</td>
                  <td className="p-3">{numFmt(b.cancelled)}</td>
                  <td className="p-3">{numFmt(b.delivered)}</td>
                  <td className="p-3"><span className={`px-2 py-1 rounded-full text-[10px] font-bold ${badgeClass(b.compRate)}`}>{b.compRate}%</span></td>
                  <td className="p-3"><span className={`px-2 py-1 rounded-full text-[10px] font-bold ${b.compRate > 0 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>{b.rejRate}%</span></td>
                  <td className="p-3">{fmt(b.qtyOut, 0)}</td>
                  <td className="p-3">{timeBadge(b.avgResp)}</td>
                  <td className="p-3">{confirmBadge(b.avgConfHrs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Time + Branch Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
            <span>متوسط وقت رد المورد (دقيقة)</span>
            <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Response Time</span>
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analysis.branchStats.map(b => ({ name: b.name.replace(/\(.*?\)/g, '').trim(), value: b.avgResp !== null ? Math.round(b.avgResp * 10) / 10 : 0 }))} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {analysis.branchStats.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.avgResp !== null && entry.avgResp > 15 ? '#ff5c5c' : entry.avgResp !== null && entry.avgResp > 12 ? '#ffb547' : '#3ecf8e'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
            <span>متوسط وقت تأكيد الفرع (ساعة)</span>
            <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Confirm Time</span>
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analysis.branchStats.map(b => ({ name: b.name.replace(/\(.*?\)/g, '').trim(), value: b.avgConfHrs !== null ? Math.round(b.avgConfHrs * 10) / 10 : 0 }))} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {analysis.branchStats.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.avgConfHrs !== null && entry.avgConfHrs > 48 ? '#ff5c5c' : entry.avgConfHrs !== null && entry.avgConfHrs > 24 ? '#ffb547' : '#3ecf8e'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Supplier Activity */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
          <span>نشاط الفروع كمورد — عدد الطلبات المستقبَلة</span>
          <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Supplier Activity</span>
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={analysis.supplierData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="value" fill="#a78bfa" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Alerts */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center gap-2">
          <span className="w-1 h-4 bg-blue-500 rounded-full"></span>
          تنبيهات وملاحظات
        </h3>
        <div className="space-y-2">
          {(() => {
            const alerts: { type: 'alert' | 'notice', msg: string }[] = [];
            
            analysis.topItems.forEach(st => {
              if (st.total >= 10 && st.completed === 0) {
                alerts.push({ type: 'alert', msg: `⚠ صنف "${st.name.slice(0, 50)}" — ${st.total} طلب بمعدل إتمام 0%! يحتاج مراجعة توفر المخزون.` });
              }
            });

            analysis.branchStats.forEach(b => {
              if (b.avgConfHrs !== null && b.avgConfHrs > 48) {
                alerts.push({ type: 'alert', msg: `⏰ فرع "${b.name}" — متوسط وقت التأكيد ${fmt(b.avgConfHrs, 0)} ساعة! يستلزم تدخلاً عاجلاً.` });
              }
              if (b.avgResp !== null && b.avgResp > 20) {
                alerts.push({ type: 'notice', msg: `⏱ فرع "${b.name}" — متوسط وقت رد المورد ${fmt(b.avgResp, 1)} دقيقة (أعلى من المتوسط).` });
              }
              if (b.rejRate > 25) {
                alerts.push({ type: 'notice', msg: `📌 فرع "${b.name}" — معدل رفض ${b.rejRate}%، يُنصح بمراجعة أسباب الرفض.` });
              }
            });

            const expiredPct = pct(analysis.expired, analysis.total);
            if (expiredPct > 10) {
              alerts.push({ type: 'notice', msg: `⌛ ${expiredPct}% من الطلبات منتهية الصلاحية (EXPIRED) — قد تحتاج لمراجعة مهل الاستجابة.` });
            }

            if (alerts.length === 0) {
              return <div className="bg-amber-50 text-amber-600 p-3 rounded-lg text-xs font-bold border border-amber-100 flex items-center gap-2">✅ لا توجد تنبيهات جوهرية — الأداء العام ضمن المعدل الطبيعي.</div>;
            }

            return alerts.map((a, i) => (
              <div key={i} className={`p-3 rounded-lg text-xs font-bold border flex items-center gap-2 ${a.type === 'alert' ? 'bg-red-50 text-red-600 border-red-100' : 'bg-amber-50 text-amber-600 border-amber-100'}`}>
                {a.msg}
              </div>
            ));
          })()}
        </div>
      </div>

      {/* Items completion rate table */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <h3 className="text-sm font-black text-slate-700 mb-4 flex items-center justify-between">
          <span>معدل إتمام الأصناف الأكثر طلباً</span>
          <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-[10px]">Completion Rate</span>
        </h3>
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b">
              <tr>
                <th className="p-3">#</th>
                <th className="p-3">الصنف</th>
                <th className="p-3">إجمالي</th>
                <th className="p-3">مكتمل</th>
                <th className="p-3">مرفوض</th>
                <th className="p-3">منتهي</th>
                <th className="p-3">معدل الإتمام</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analysis.topItems.map((item, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  <td className="p-3 text-slate-400">{idx + 1}</td>
                  <td className="p-3 font-bold text-slate-800 truncate max-w-xs" title={item.name}>{item.name}</td>
                  <td className="p-3">{item.total}</td>
                  <td className="p-3">{item.completed}</td>
                  <td className="p-3">{item.rejected}</td>
                  <td className="p-3">{item.expired}</td>
                  <td className="p-3"><span className={`px-2 py-1 rounded-full text-[10px] font-bold ${badgeClass(item.compRate)}`}>{item.compRate}%</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};

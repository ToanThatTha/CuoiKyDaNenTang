import { useMemo, useState } from 'react';
import { Button, Card, DatePicker, Empty, Radio, Select, Space, Spin, Tooltip } from 'antd';
import { LeftOutlined, PlusOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useFetch, useVenues } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import BookingDrawer from '../components/BookingDrawer';
import CreateBookingModal from '../components/CreateBookingModal';
import { BOOKING_STATUS, DOW } from '../utils/format';

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** NV01 — Theo dõi lịch sân theo ngày/tuần/từng sân */
export default function Schedule() {
  const { can } = useAuth();
  const { venues } = useVenues();
  const [date, setDate] = useState(dayjs());
  const [view, setView] = useState('day');
  const [venueId, setVenueId] = useState();
  const [courtId, setCourtId] = useState();
  const [status, setStatus] = useState([]);
  const [timeRange, setTimeRange] = useState('all');
  const [selected, setSelected] = useState(null);
  const [create, setCreate] = useState(null);

  const vId = venueId ?? venues[0]?.id;
  const params = { date: date.format('YYYY-MM-DD'), view, venueId: vId, courtId: view === 'week' ? courtId ?? venues.find((v) => v.id === vId)?.courts[0]?.id : courtId, status: status.length ? status.join(',') : undefined };
  const { data, loading, reload } = useFetch(vId ? '/admin/schedule' : null, params);

  const range = useMemo(() => {
    if (!data?.courts?.length) return null;
    let open = Math.min(...data.courts.map((c) => toMin(c.openTime)));
    let close = Math.max(...data.courts.map((c) => toMin(c.closeTime)));
    if (timeRange === 'morning') close = Math.min(close, 12 * 60);
    if (timeRange === 'afternoon') { open = Math.max(open, 12 * 60); close = Math.min(close, 17 * 60); }
    if (timeRange === 'evening') open = Math.max(open, 17 * 60);
    const slots = [];
    for (let m = open; m < close; m += 30) slots.push(m);
    return slots;
  }, [data, timeRange]);

  // Hàng: ngày-view → mỗi sân; tuần-view → mỗi ngày của 1 sân
  const rows = useMemo(() => {
    if (!data) return [];
    if (view === 'day') return data.courts.map((c) => ({ key: c.id, label: c.name, court: c, date: data.from }));
    const c = data.courts[0];
    if (!c) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const d = dayjs(data.from).add(i, 'day');
      return { key: d.format('YYYY-MM-DD'), label: `${DOW[d.day()]} ${d.format('DD/MM')}`, court: c, date: d.format('YYYY-MM-DD') };
    });
  }, [data, view]);

  const cellInfo = (row, m) => {
    const t0 = dayjs(`${row.date}T${fmt(m)}:00+07:00`);
    const t1 = t0.add(30, 'minute');
    const bk = data.bookings.find((b) => b.courtId === row.court.id && b.date === row.date && toMin(b.startTime) <= m && toMin(b.endTime === '24:00' ? '23:59' : b.endTime) > m);
    if (bk) return { type: 'booked', bk, first: toMin(bk.startTime) === m };
    const bl = data.blocks.find((x) => x.courtId === row.court.id && dayjs(x.startAt) < t1 && dayjs(x.endAt) > t0);
    if (bl || row.court.status !== 'ACTIVE') return { type: 'blocked', reason: bl?.reason || 'Bảo trì' };
    if (m < toMin(row.court.openTime) || m >= toMin(row.court.closeTime)) return { type: 'past' };
    if (t1 < dayjs()) return { type: 'past' };
    return { type: 'free' };
  };

  const venue = venues.find((v) => v.id === vId);
  const shift = (n) => setDate(date.add(n, view === 'week' ? 'week' : 'day'));

  return (
    <>
      <div className="page-header">
        <h2>Lịch sân</h2>
        {can('bookings.create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreate({})}>Đặt tại quầy</Button>}
      </div>
      <Card>
        <div className="toolbar">
          {venues.length > 1 && <Select style={{ width: 220 }} value={vId} onChange={(v) => { setVenueId(v); setCourtId(undefined); }} options={venues.map((v) => ({ value: v.id, label: v.name }))} />}
          <Radio.Group value={view} onChange={(e) => setView(e.target.value)} optionType="button" options={[{ value: 'day', label: 'Ngày' }, { value: 'week', label: 'Tuần' }]} />
          {view === 'week' ? (
            <Select style={{ width: 140 }} value={params.courtId} onChange={setCourtId} options={(venue?.courts || []).map((c) => ({ value: c.id, label: c.name }))} />
          ) : (
            <Select allowClear placeholder="Tất cả sân" style={{ width: 140 }} value={courtId} onChange={setCourtId} options={(venue?.courts || []).map((c) => ({ value: c.id, label: c.name }))} />
          )}
          <Space.Compact>
            <Button icon={<LeftOutlined />} onClick={() => shift(-1)} />
            <DatePicker value={date} onChange={(d) => d && setDate(d)} format="DD/MM/YYYY" allowClear={false} picker={view === 'week' ? 'week' : 'date'} />
            <Button icon={<RightOutlined />} onClick={() => shift(1)} />
          </Space.Compact>
          <Button onClick={() => setDate(dayjs())}>Hôm nay</Button>
          <Select mode="multiple" allowClear placeholder="Lọc trạng thái" style={{ minWidth: 180 }} value={status} onChange={setStatus} options={['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_USE', 'COMPLETED'].map((s) => ({ value: s, label: BOOKING_STATUS[s].label }))} />
          <Select style={{ width: 140 }} value={timeRange} onChange={setTimeRange} options={[{ value: 'all', label: 'Cả ngày' }, { value: 'morning', label: 'Sáng (<12h)' }, { value: 'afternoon', label: 'Chiều (12–17h)' }, { value: 'evening', label: 'Tối (>17h)' }]} />
          <Button icon={<ReloadOutlined />} onClick={reload} />
        </div>
        <div className="legend">
          <span style={{ '--c': '#fff', border: 0 }}>Trống</span>
          {['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_USE', 'COMPLETED'].map((s) => (
            <span key={s} style={{ '--c': { PENDING: '#d97706', CONFIRMED: '#2563eb', CHECKED_IN: '#0891b2', IN_USE: '#7c3aed', COMPLETED: '#16a34a' }[s] }}>{BOOKING_STATUS[s].label}</span>
          ))}
          <span style={{ '--c': '#fde68a' }}>Bảo trì / khóa</span>
          <span style={{ '--c': '#e5e7eb' }}>Đã qua</span>
        </div>
        <Spin spinning={loading}>
          {!range ? (
            <Empty />
          ) : (
            <div className="schedule-wrap">
              <table className="schedule">
                <thead>
                  <tr>
                    <th>{view === 'day' ? 'Sân' : 'Ngày'}</th>
                    {range.map((m) => <th key={m}>{m % 60 === 0 ? fmt(m) : ''}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <td className="court-name">{row.label}</td>
                      {range.map((m) => {
                        const c = cellInfo(row, m);
                        if (c.type === 'booked') {
                                                    // Ô đã đặt chỉ tô màu; rê chuột mới hiện thông tin khách
                          const tip = (
                            <div style={{ lineHeight: 1.6 }}>
                              <b>{c.bk.customerName || 'Khách'}</b>
                              {c.bk.customerPhone && <div>{c.bk.customerPhone}</div>}
                              <div>{c.bk.startTime}–{c.bk.endTime}</div>
                              <div>Mã: {c.bk.code}</div>
                              <div>{c.bk.statusLabel}</div>
                            </div>
                          );
                          return (
                            <Tooltip key={m} title={tip} mouseEnterDelay={0.1}>
                              <td className={`slot booked st-${c.bk.status}${c.first ? ' bk-start' : ''}`} onClick={() => setSelected(c.bk.id)} />
                            </Tooltip>
                          );
                        }
                        if (c.type === 'blocked') return <Tooltip key={m} title={c.reason}><td className="slot blocked" /></Tooltip>;
                        if (c.type === 'past') return <td key={m} className="slot past" />;
                        return <td key={m} className="slot free" title={`Trống ${fmt(m)} — bấm để đặt`} onClick={() => can('bookings.create') && setCreate({ courtId: row.court.id, date: row.date, startTime: fmt(m) })} />;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Spin>
      </Card>
      <BookingDrawer open={!!selected} bookingId={selected} onClose={() => setSelected(null)} onChanged={reload} />
      <CreateBookingModal open={!!create} initial={create} onClose={() => setCreate(null)} onCreated={() => { setCreate(null); reload(); }} />
    </>
  );
}

import { useState } from 'react';
import { Button, Card, DatePicker, Input, Select, Table, Tag } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useFetch, useVenues } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import BookingDrawer from '../components/BookingDrawer';
import CreateBookingModal from '../components/CreateBookingModal';
import { BookingStatusTag, PaymentStatusTag } from '../components/Tags';
import { BOOKING_STATUS, PAYMENT_STATUS, money, dt } from '../utils/format';

/** NV02 — Tra cứu & xử lý đơn đặt sân */
export default function Bookings() {
  const { can } = useAuth();
  const { venues } = useVenues();
  const [filters, setFilters] = useState({ page: 1, pageSize: 20 });
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [create, setCreate] = useState(false);
  const { data, loading, reload } = useFetch('/admin/bookings', filters);
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));

  return (
    <>
      <div className="page-header">
        <h2>Đơn đặt sân</h2>
        {can('bookings.create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreate(true)}>Tạo đơn tại quầy</Button>}
      </div>
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Mã đơn, tên, SĐT khách" style={{ width: 260 }} value={q} onChange={(e) => setQ(e.target.value)} onSearch={(v) => set({ q: v || undefined })} />
          <Select mode="multiple" allowClear placeholder="Trạng thái" style={{ minWidth: 200 }} onChange={(v) => set({ status: v.length ? v.join(',') : undefined })} options={Object.entries(BOOKING_STATUS).map(([k, s]) => ({ value: k, label: s.label }))} />
          <Select allowClear placeholder="Thanh toán" style={{ width: 160 }} onChange={(v) => set({ paymentStatus: v })} options={Object.entries(PAYMENT_STATUS).map(([k, s]) => ({ value: k, label: s.label }))} />
          {venues.length > 1 && <Select allowClear placeholder="Cơ sở" style={{ width: 200 }} onChange={(v) => set({ venueId: v })} options={venues.map((v) => ({ value: v.id, label: v.name }))} />}
          <DatePicker.RangePicker format="DD/MM/YYYY" onChange={(r) => set({ from: r?.[0]?.format('YYYY-MM-DD'), to: r?.[1]?.format('YYYY-MM-DD') })} />
          <Button icon={<ReloadOutlined />} onClick={reload} />
        </div>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={data?.items}
          scroll={{ x: 1000 }}
          onRow={(r) => ({ onClick: () => setSelected(r.id), style: { cursor: 'pointer' } })}
          pagination={{ current: filters.page, pageSize: filters.pageSize, total: data?.total, showSizeChanger: true, onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })) }}
          columns={[
            { title: 'Mã đơn', dataIndex: 'code', render: (v) => <b>{v}</b> },
            { title: 'Khách', render: (r) => <>{r.customerName}<div style={{ fontSize: 12, color: '#6b7280' }}>{r.customerPhone}</div></> },
            { title: 'Sân', render: (r) => <>{r.court.name}<div style={{ fontSize: 12, color: '#6b7280' }}>{r.court.venue.name}</div></> },
            { title: 'Thời gian', render: (r) => <>{r.startTime}–{r.endTime}<div style={{ fontSize: 12 }}>{dayjs(r.startAt).format('ddd DD/MM/YYYY')}</div></> },
            { title: 'Tổng', dataIndex: 'total', render: money, align: 'right' },
            { title: 'Còn lại', dataIndex: 'remaining', render: (v) => (v ? <span style={{ color: '#dc2626' }}>{money(v)}</span> : '—'), align: 'right' },
            { title: 'Trạng thái', dataIndex: 'status', render: (v) => <BookingStatusTag value={v} /> },
            { title: 'Thanh toán', dataIndex: 'paymentStatus', render: (v, r) => <><PaymentStatusTag value={v} />{r.paymentMethod === 'VNPAY' && <Tag>VNPAY</Tag>}</> },
            { title: 'Tạo lúc', dataIndex: 'createdAt', render: dt },
          ]}
        />
      </Card>
      <BookingDrawer open={!!selected} bookingId={selected} onClose={() => setSelected(null)} onChanged={reload} />
      <CreateBookingModal open={create} onClose={() => setCreate(false)} onCreated={(b) => { setCreate(false); reload(); setSelected(b.id); }} />
    </>
  );
}

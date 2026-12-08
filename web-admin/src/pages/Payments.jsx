import { useState } from 'react';
import { Card, DatePicker, Input, Select, Statistic, Table, Tag, Button } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useFetch } from '../api/hooks';
import BookingDrawer from '../components/BookingDrawer';
import { TxnStatusTag, PaymentStatusTag } from '../components/Tags';
import { METHOD, TXN_STATUS, money, dt } from '../utils/format';

/** NV03/QL05 — Danh sách giao dịch & đối chiếu với đơn */
export default function Payments() {
  const [filters, setFilters] = useState({ page: 1, pageSize: 20 });
  const [selected, setSelected] = useState(null);
  const { data, loading, reload } = useFetch('/admin/payments', filters);
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  return (
    <>
      <div className="page-header">
        <h2>Thanh toán</h2>
        <Statistic title="Tổng thành công (theo bộ lọc)" value={data?.successAmount || 0} formatter={(v) => money(v)} />
      </div>
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Mã đơn / mã GD / biên nhận" style={{ width: 260 }} onSearch={(v) => set({ q: v || undefined })} />
          <Select allowClear placeholder="Phương thức" style={{ width: 150 }} onChange={(v) => set({ method: v })} options={Object.entries(METHOD).map(([k, l]) => ({ value: k, label: l }))} />
          <Select allowClear placeholder="Trạng thái" style={{ width: 150 }} onChange={(v) => set({ status: v })} options={Object.entries(TXN_STATUS).map(([k, s]) => ({ value: k, label: s.label }))} />
          <DatePicker.RangePicker format="DD/MM/YYYY" onChange={(r) => set({ from: r?.[0]?.format('YYYY-MM-DD'), to: r?.[1]?.format('YYYY-MM-DD') })} />
          <Button icon={<ReloadOutlined />} onClick={reload} />
        </div>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={data?.items}
          scroll={{ x: 1100 }}
          pagination={{ current: filters.page, pageSize: filters.pageSize, total: data?.total, onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })) }}
          columns={[
            { title: 'Thời gian', render: (p) => dt(p.paidAt || p.createdAt) },
            { title: 'Đơn', render: (p) => <a onClick={() => setSelected(p.booking.id)}>{p.booking.code}</a> },
            { title: 'Khách', render: (p) => p.booking.customer?.fullName || p.booking.guestName },
            { title: 'PT', dataIndex: 'method', render: (v) => METHOD[v] },
            { title: 'Mục đích', dataIndex: 'purpose', render: (v) => ({ DEPOSIT: 'Cọc', FULL: 'Toàn bộ', REMAINING: 'Phần còn lại' })[v] },
            { title: 'Số tiền', dataIndex: 'amount', render: money, align: 'right' },
            { title: 'Trạng thái', dataIndex: 'status', render: (v, p) => <><TxnStatusTag value={v} />{p.verified && <Tag color="green">Đã xác minh</Tag>}</> },
            { title: 'Mã GD cổng', dataIndex: 'gatewayTransactionNo' },
            { title: 'Biên nhận', dataIndex: 'receiptNo' },
            { title: 'Thu bởi', render: (p) => p.collectedBy?.fullName },
            { title: 'Đối chiếu đơn', render: (p) => <><PaymentStatusTag value={p.booking.paymentStatus} /><div style={{ fontSize: 12 }}>{money(p.booking.paidAmount)} / {money(p.booking.total)} (cọc {money(p.booking.deposit)})</div></> },
          ]}
        />
      </Card>
      <BookingDrawer open={!!selected} bookingId={selected} onClose={() => setSelected(null)} onChanged={reload} />
    </>
  );
}

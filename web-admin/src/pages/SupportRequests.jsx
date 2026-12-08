import { useState } from 'react';
import { App, Button, Card, Input, Modal, Select, Space, Table } from 'antd';
import { useFetch } from '../api/hooks';
import api, { errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import BookingDrawer from '../components/BookingDrawer';
import { SupportStatusTag, BookingStatusTag } from '../components/Tags';
import { SUPPORT_STATUS, SUPPORT_TYPE, dt } from '../utils/format';
import dayjs from 'dayjs';

/** NV04 — Tiếp nhận yêu cầu đổi/hủy lịch, chuyển quản lý phê duyệt */
export default function SupportRequests() {
  const { message, modal } = App.useApp();
  const { can } = useAuth();
  const [filters, setFilters] = useState({ page: 1, pageSize: 20, status: 'OPEN,ESCALATED' });
  const [booking, setBooking] = useState(null);
  const { data, loading, reload } = useFetch('/admin/support-requests', filters);

  const act = (r, action, needNote) => {
    let note = '';
    modal.confirm({
      title: { escalate: 'Chuyển quản lý phê duyệt', resolve: 'Đánh dấu đã xử lý', approve: 'Phê duyệt yêu cầu', reject: 'Từ chối yêu cầu' }[action],
      content: (
        <>
          {action === 'approve' && r.type === 'RESCHEDULE' && <p>Đổi sang: <b>{r.requestedStartAt ? dayjs(r.requestedStartAt).format('HH:mm DD/MM/YYYY') : '(khách chưa chọn giờ — hãy đổi lịch trực tiếp trên đơn)'}</b></p>}
          {action === 'approve' && r.type === 'CANCEL' && <p>Đơn {r.booking?.code} sẽ bị hủy và khách được thông báo.</p>}
          <Input.TextArea rows={2} placeholder={needNote ? 'Ghi chú (bắt buộc)' : 'Ghi chú'} onChange={(e) => (note = e.target.value)} />
        </>
      ),
      onOk: async () => {
        if (needNote && !note.trim()) {
          message.warning('Vui lòng nhập ghi chú');
          throw new Error('note');
        }
        try {
          await api.post(`/admin/support-requests/${r.id}/${action}`, { note });
          message.success('Đã cập nhật');
          reload();
        } catch (e) {
          message.error(errMsg(e));
          throw e;
        }
      },
    });
  };

  return (
    <>
      <div className="page-header"><h2>Yêu cầu hỗ trợ</h2></div>
      <Card>
        <div className="toolbar">
          <Select style={{ width: 240 }} value={filters.status} onChange={(v) => setFilters((f) => ({ ...f, page: 1, status: v }))}
            options={[{ value: 'OPEN,ESCALATED', label: 'Đang chờ xử lý' }, ...Object.entries(SUPPORT_STATUS).map(([k, s]) => ({ value: k, label: s.label })), { value: undefined, label: 'Tất cả' }]} />
          <Select allowClear placeholder="Loại" style={{ width: 140 }} onChange={(v) => setFilters((f) => ({ ...f, page: 1, type: v }))} options={Object.entries(SUPPORT_TYPE).map(([k, l]) => ({ value: k, label: l }))} />
        </div>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={data?.items}
          scroll={{ x: 1000 }}
          pagination={{ current: filters.page, pageSize: filters.pageSize, total: data?.total, onChange: (page) => setFilters((f) => ({ ...f, page })) }}
          columns={[
            { title: 'Ngày', dataIndex: 'createdAt', render: dt },
            { title: 'Loại', dataIndex: 'type', render: (v) => SUPPORT_TYPE[v] },
            { title: 'Khách', render: (r) => <>{r.customer?.fullName}<div style={{ fontSize: 12 }}>{r.customer?.phone}</div></> },
            { title: 'Đơn', render: (r) => r.booking && <><a onClick={() => setBooking(r.booking.id)}>{r.booking.code}</a> <BookingStatusTag value={r.booking.status} /><div style={{ fontSize: 12 }}>{r.booking.court?.name} {r.booking.startTime} {r.booking.date}</div></> },
            { title: 'Nội dung', dataIndex: 'content', width: 260 },
            { title: 'Giờ mong muốn', render: (r) => (r.requestedStartAt ? dayjs(r.requestedStartAt).format('HH:mm DD/MM') : '') },
            { title: 'Trạng thái', dataIndex: 'status', render: (v) => <SupportStatusTag value={v} /> },
            {
              title: '', fixed: 'right',
              render: (r) => ['OPEN', 'ESCALATED'].includes(r.status) && (
                <Space wrap>
                  {r.status === 'OPEN' && can('support.handle') && <Button size="small" onClick={() => act(r, 'escalate')}>Chuyển QL</Button>}
                  {can('support.approve') && ['RESCHEDULE', 'CANCEL'].includes(r.type) && <Button size="small" type="primary" onClick={() => act(r, 'approve')}>Duyệt</Button>}
                  {can('support.approve') && <Button size="small" danger onClick={() => act(r, 'reject', true)}>Từ chối</Button>}
                  <Button size="small" onClick={() => act(r, 'resolve')}>Đã xử lý</Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>
      <BookingDrawer open={!!booking} bookingId={booking} onClose={() => setBooking(null)} onChanged={reload} />
    </>
  );
}

import { useState } from 'react';
import { App, Button, Card, Descriptions, Drawer, Form, Input, Modal, Select, Statistic, Table, Tabs, Row, Col } from 'antd';
import { useFetch } from '../api/hooks';
import api, { errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import BookingDrawer from '../components/BookingDrawer';
import { BookingStatusTag, PaymentStatusTag, TxnStatusTag, UserStatusTag, SupportStatusTag } from '../components/Tags';
import { USER_STATUS, METHOD, SUPPORT_TYPE, money, dt } from '../utils/format';

/** NV04/QL08 — Tra cứu khách hàng, lịch sử, khóa/hạn chế */
export default function Customers() {
  const [filters, setFilters] = useState({ page: 1, pageSize: 20 });
  const [selected, setSelected] = useState(null);
  const { data, loading, reload } = useFetch('/admin/customers', filters);
  const { isAdmin } = useAuth();
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  return (
    <>
      <div className="page-header"><h2>Khách hàng</h2></div>
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Tên, SĐT, email" style={{ width: 260 }} onSearch={(v) => set({ q: v || undefined })} />
          <Select allowClear placeholder="Trạng thái" style={{ width: 160 }} onChange={(v) => set({ status: v })} options={Object.entries(USER_STATUS).map(([k, s]) => ({ value: k, label: s.label }))} />
        </div>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={data?.items}
          scroll={{ x: 800 }}
          onRow={(r) => ({ onClick: () => setSelected(r.id), style: { cursor: 'pointer' } })}
          pagination={{ current: filters.page, pageSize: filters.pageSize, total: data?.total, onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })) }}
          columns={[
            { title: 'Họ tên', dataIndex: 'fullName', render: (v) => <b>{v}</b> },
            { title: 'SĐT', dataIndex: 'phone' },
            { title: 'Email', dataIndex: 'email' },
            { title: 'Số đơn', render: (r) => r._count.bookings },
            {
              title: isAdmin ? 'Trạng thái' : 'Trạng thái tại cơ sở',
              render: (r) => (isAdmin || r.status !== 'ACTIVE' ? <UserStatusTag value={r.status} /> : <UserStatusTag value={r.venueStatus?.status ?? 'ACTIVE'} />),
            },
            { title: 'Ngày tạo', dataIndex: 'createdAt', render: dt },
          ]}
        />
      </Card>
      <CustomerDrawer id={selected} onClose={() => setSelected(null)} onChanged={reload} />
    </>
  );
}

function CustomerDrawer({ id, onClose, onChanged }) {
  const { message } = App.useApp();
  const { can, isAdmin } = useAuth();
  const { data, loading, reload } = useFetch(id ? `/admin/customers/${id}` : null);
  const [booking, setBooking] = useState(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [form] = Form.useForm();
  const [noteForm] = Form.useForm();

  const saveStatus = async (v) => {
    try {
      await api.patch(`/admin/customers/${id}/status`, v);
      message.success('Đã cập nhật trạng thái');
      setStatusOpen(false);
      reload();
      onChanged();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const saveNote = async (v) => {
    try {
      await api.post('/admin/support-requests', { ...v, customerId: id });
      message.success('Đã ghi nhận');
      setNoteOpen(false);
      noteForm.resetFields();
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  return (
    <Drawer open={!!id} onClose={onClose} width={Math.min(820, window.innerWidth)} title={data?.fullName || 'Khách hàng'} loading={loading} destroyOnClose
      extra={data && (
        <>
          {can('support.handle') && <Button onClick={() => setNoteOpen(true)} style={{ marginRight: 8 }}>Ghi nhận vi phạm / yêu cầu</Button>}
          {can('customers.manage') && <Button type="primary" danger={data.status === 'ACTIVE'} onClick={() => { const cur = isAdmin ? data.status : data.venueStatus?.status ?? 'ACTIVE'; form.setFieldsValue({ status: cur === 'ACTIVE' ? 'RESTRICTED' : 'ACTIVE', reason: '' }); setStatusOpen(true); }}>Khóa / hạn chế</Button>}
        </>
      )}>
      {data && (
        <>
          <Descriptions bordered size="small" column={window.innerWidth < 640 ? 1 : 2}>
            <Descriptions.Item label="SĐT">{data.phone}</Descriptions.Item>
            <Descriptions.Item label="Email">{data.email}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái hệ thống"><UserStatusTag value={data.status} /> {data.statusReason}</Descriptions.Item>
            {!isAdmin && <Descriptions.Item label="Tại cơ sở của bạn"><UserStatusTag value={data.venueStatus?.status ?? 'ACTIVE'} /> {data.venueStatus?.reason}</Descriptions.Item>}
            <Descriptions.Item label="Đăng nhập gần nhất">{dt(data.lastLoginAt)}</Descriptions.Item>
          </Descriptions>
          <Row gutter={16} style={{ margin: '16px 0' }}>
            <Col span={8}><Statistic title="Tổng đã thanh toán" value={data.stats.totalPaid} formatter={money} /></Col>
            <Col span={8}><Statistic title="Hoàn thành" value={data.stats.byStatus.COMPLETED || 0} /></Col>
            <Col span={8}><Statistic title="Hủy / từ chối" value={(data.stats.byStatus.CANCELLED || 0) + (data.stats.byStatus.REJECTED || 0)} /></Col>
          </Row>
          <Tabs
            items={[
              {
                key: 'b', label: `Lịch sử đặt (${data.bookings.length})`,
                children: <Table size="small" rowKey="id" dataSource={data.bookings} onRow={(r) => ({ onClick: () => setBooking(r.id), style: { cursor: 'pointer' } })} columns={[
                  { title: 'Mã', dataIndex: 'code' }, { title: 'Sân', render: (r) => `${r.court.name} — ${r.court.venue.name}` },
                  { title: 'Thời gian', render: (r) => `${r.startTime}–${r.endTime} ${r.date}` }, { title: 'Tổng', dataIndex: 'total', render: money },
                  { title: 'TT', dataIndex: 'status', render: (v) => <BookingStatusTag value={v} /> }, { title: 'Thanh toán', dataIndex: 'paymentStatus', render: (v) => <PaymentStatusTag value={v} /> },
                ]} />,
              },
              {
                key: 'p', label: `Thanh toán (${data.payments.length})`,
                children: <Table size="small" rowKey="id" dataSource={data.payments} columns={[
                  { title: 'Thời gian', render: (p) => dt(p.paidAt || p.createdAt) }, { title: 'Đơn', render: (p) => p.booking.code }, { title: 'PT', dataIndex: 'method', render: (v) => METHOD[v] },
                  { title: 'Số tiền', dataIndex: 'amount', render: money }, { title: 'TT', dataIndex: 'status', render: (v) => <TxnStatusTag value={v} /> }, { title: 'Mã', render: (p) => p.receiptNo || p.txnRef },
                ]} />,
              },
              {
                key: 'r', label: `Yêu cầu / vi phạm (${data.requests.length})`,
                children: <Table size="small" rowKey="id" dataSource={data.requests} columns={[
                  { title: 'Ngày', dataIndex: 'createdAt', render: dt }, { title: 'Loại', dataIndex: 'type', render: (v) => SUPPORT_TYPE[v] }, { title: 'Đơn', render: (r) => r.booking?.code },
                  { title: 'Nội dung', dataIndex: 'content' }, { title: 'TT', dataIndex: 'status', render: (v) => <SupportStatusTag value={v} /> }, { title: 'Xử lý', render: (r) => r.resolutionNote },
                ]} />,
              },
            ]}
          />
          <Modal title={isAdmin ? 'Cập nhật trạng thái tài khoản (toàn hệ thống)' : 'Khóa / hạn chế khách tại cơ sở của bạn'} open={statusOpen} onCancel={() => setStatusOpen(false)} onOk={() => form.submit()}>
            <Form form={form} layout="vertical" onFinish={saveStatus}>
              <Form.Item name="status" label="Trạng thái"><Select options={isAdmin
                ? [{ value: 'ACTIVE', label: 'Hoạt động bình thường' }, { value: 'RESTRICTED', label: 'Hạn chế (chỉ giữ 1 đơn chưa hoàn thành)' }, { value: 'LOCKED', label: 'Khóa (không đăng nhập được)' }]
                : [{ value: 'ACTIVE', label: 'Cho phép đặt sân bình thường' }, { value: 'RESTRICTED', label: 'Hạn chế (chỉ giữ 1 đơn chưa hoàn thành tại cơ sở)' }, { value: 'LOCKED', label: 'Cấm đặt sân tại cơ sở này' }]} /></Form.Item>
              <Form.Item name="reason" label="Lý do (theo chính sách)"><Input.TextArea rows={2} /></Form.Item>
            </Form>
          </Modal>
          <Modal title="Ghi nhận vi phạm / yêu cầu" open={noteOpen} onCancel={() => setNoteOpen(false)} onOk={() => noteForm.submit()}>
            <Form form={noteForm} layout="vertical" onFinish={saveNote} initialValues={{ type: 'VIOLATION' }}>
              <Form.Item name="type" label="Loại"><Select options={[{ value: 'VIOLATION', label: 'Vi phạm quy định' }, { value: 'OTHER', label: 'Khác' }]} /></Form.Item>
              <Form.Item name="content" label="Nội dung" rules={[{ required: true, min: 3 }]}><Input.TextArea rows={3} /></Form.Item>
              <Form.Item name="escalate" label="Chuyển quản lý xử lý?" initialValue={false}><Select options={[{ value: false, label: 'Không' }, { value: true, label: 'Có' }]} /></Form.Item>
            </Form>
          </Modal>
          <BookingDrawer open={!!booking} bookingId={booking} onClose={() => setBooking(null)} onChanged={reload} />
        </>
      )}
    </Drawer>
  );
}

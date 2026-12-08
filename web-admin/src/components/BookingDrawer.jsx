import { useEffect, useState } from 'react';
import { App, Button, Descriptions, Drawer, Form, Input, InputNumber, Modal, Select, Space, Table, Timeline, DatePicker, Typography, Divider, Alert, Tag } from 'antd';
import dayjs from 'dayjs';
import api, { errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { BookingStatusTag, PaymentStatusTag, TxnStatusTag } from './Tags';
import { money, dt, METHOD, durationOptions, timeOptions, BOOKING_STATUS } from '../utils/format';
import { useVenues } from '../api/hooks';

const ACTION_LABEL = {
  confirm: 'Xác nhận đơn', reject: 'Từ chối', 'check-in': 'Khách đã đến', start: 'Bắt đầu sử dụng', complete: 'Hoàn thành', cancel: 'Hủy đơn',
};
const ACTIONS_BY_STATUS = {
  PENDING: ['confirm', 'reject', 'cancel'],
  CONFIRMED: ['check-in', 'start', 'cancel'],
  CHECKED_IN: ['start', 'complete', 'cancel'],
  IN_USE: ['complete'],
};
const NEED_REASON = ['reject', 'cancel'];

/** NV02/NV03 — Chi tiết & xử lý đơn */
export default function BookingDrawer({ bookingId, open, onClose, onChanged }) {
  const { message, modal } = App.useApp();
  const { can } = useAuth();
  const [b, setB] = useState(null);
  const [loading, setLoading] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [resOpen, setResOpen] = useState(false);

  const load = async () => {
    if (!bookingId) return;
    setLoading(true);
    try {
      setB((await api.get(`/admin/bookings/${bookingId}`)).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, open]);

  const changed = () => {
    load();
    onChanged?.();
  };

  const doAction = (action) => {
    let reason = '';
    modal.confirm({
      title: ACTION_LABEL[action],
      content: NEED_REASON.includes(action) ? (
        <Input.TextArea autoFocus rows={3} placeholder="Lý do (bắt buộc)" onChange={(e) => (reason = e.target.value)} />
      ) : (
        `Chuyển đơn ${b.code} sang "${ACTION_LABEL[action]}"?`
      ),
      okButtonProps: { danger: NEED_REASON.includes(action) },
      onOk: async () => {
        if (NEED_REASON.includes(action) && !reason.trim()) {
          message.warning('Vui lòng nhập lý do');
          throw new Error('reason');
        }
        try {
          await api.post(`/admin/bookings/${b.id}/${action}`, { reason });
          message.success('Đã cập nhật');
          changed();
        } catch (e) {
          message.error(errMsg(e));
          throw e;
        }
      },
    });
  };

  const refund = () => {
    let note = '';
    modal.confirm({
      title: 'Ghi nhận đã hoàn tiền',
      content: <Input.TextArea rows={3} placeholder="Ghi chú (hình thức, mã giao dịch hoàn...)" onChange={(e) => (note = e.target.value)} />,
      onOk: async () => {
        try {
          await api.post(`/admin/bookings/${b.id}/refund`, { note });
          message.success('Đã ghi nhận hoàn tiền');
          changed();
        } catch (e) {
          message.error(errMsg(e));
          throw e;
        }
      },
    });
  };

  const voidPayment = (p) => {
    let reason = '';
    modal.confirm({
      title: `Hủy phiếu thu ${p.receiptNo}`,
      content: <Input.TextArea rows={2} placeholder="Lý do" onChange={(e) => (reason = e.target.value)} />,
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.post(`/admin/payments/${p.id}/void`, { reason });
          message.success('Đã hủy phiếu thu');
          changed();
        } catch (e) {
          message.error(errMsg(e));
          throw e;
        }
      },
    });
  };

  const queryGateway = async (p) => {
    try {
      const { data } = await api.post(`/admin/payments/${p.id}/query`);
      modal.info({ title: 'Kết quả truy vấn cổng thanh toán', width: 560, content: <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(data, null, 2)}</pre> });
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const actions = b ? ACTIONS_BY_STATUS[b.status] || [] : [];

  return (
    <Drawer title={b ? `Đơn ${b.code}` : 'Chi tiết đơn'} width={Math.min(720, window.innerWidth)} open={open} onClose={onClose} loading={loading} destroyOnClose>
      {b && (
        <>
          <Space wrap style={{ marginBottom: 16 }}>
            {can('bookings.manage') &&
              actions.map((a) => (
                <Button key={a} type={a === 'confirm' || a === 'complete' ? 'primary' : 'default'} danger={NEED_REASON.includes(a)} onClick={() => doAction(a)}>
                  {ACTION_LABEL[a]}
                </Button>
              ))}
            {can('bookings.manage') && ['PENDING', 'CONFIRMED'].includes(b.status) && <Button onClick={() => setResOpen(true)}>Đổi lịch</Button>}
            {can('payments.collect') && !['CANCELLED', 'REJECTED'].includes(b.status) && b.remaining > 0 && (
              <Button type="primary" ghost onClick={() => setPayOpen(true)}>Thu tiền</Button>
            )}
            {can('payments.manage') && ['CANCELLED', 'REJECTED'].includes(b.status) && b.paidAmount > 0 && b.paymentStatus !== 'REFUNDED' && (
              <Button onClick={refund}>Ghi nhận hoàn tiền</Button>
            )}
          </Space>

          <Descriptions bordered size="small" column={window.innerWidth < 640 ? 1 : 2}>
            <Descriptions.Item label="Trạng thái"><BookingStatusTag value={b.status} /></Descriptions.Item>
            <Descriptions.Item label="Thanh toán"><PaymentStatusTag value={b.paymentStatus} /></Descriptions.Item>
            <Descriptions.Item label="Khách hàng">{b.customerName} {!b.customerId && <Tag>Vãng lai</Tag>}</Descriptions.Item>
            <Descriptions.Item label="SĐT">{b.customerPhone}</Descriptions.Item>
            <Descriptions.Item label="Sân">{b.court.name} — {b.court.venue.name}</Descriptions.Item>
            <Descriptions.Item label="Thời gian">{b.startTime}–{b.endTime} {dayjs(b.startAt).format('DD/MM/YYYY')}</Descriptions.Item>
            <Descriptions.Item label="Tạm tính">{money(b.subtotal)}</Descriptions.Item>
            <Descriptions.Item label="Giảm giá">{money(b.discount)} {b.promotion && <Tag color="green">{b.promotion.code}</Tag>}</Descriptions.Item>
            <Descriptions.Item label="Tổng tiền"><b>{money(b.total)}</b></Descriptions.Item>
            <Descriptions.Item label="Tiền cọc">{money(b.deposit)}</Descriptions.Item>
            <Descriptions.Item label="Đã trả">{money(b.paidAmount)}</Descriptions.Item>
            <Descriptions.Item label="Còn lại"><b style={{ color: b.remaining ? '#dc2626' : undefined }}>{money(b.remaining)}</b></Descriptions.Item>
            <Descriptions.Item label="PT dự kiến">{METHOD[b.paymentMethod]}</Descriptions.Item>
            <Descriptions.Item label="Tạo lúc">{dt(b.createdAt)} {b.createdBy && `(${b.createdBy.fullName})`}</Descriptions.Item>
            {b.note && <Descriptions.Item label="Ghi chú" span={2}>{b.note}</Descriptions.Item>}
            {b.statusReason && <Descriptions.Item label="Lý do" span={2}>{b.statusReason}</Descriptions.Item>}
          </Descriptions>

          <Divider orientation="left" plain>Chi tiết giá (đã chốt khi đặt)</Divider>
          <Table
            size="small"
            pagination={false}
            rowKey="from"
            dataSource={b.priceBreakdown?.segments || []}
            columns={[
              { title: 'Khung', render: (r) => `${r.from}–${r.to}` },
              { title: 'Loại giá', dataIndex: 'ruleName', render: (v, r) => <>{v} {r.isPeak && <Tag color="orange">Cao điểm</Tag>}{r.holiday && <Tag color="red">Lễ</Tag>}</> },
              { title: 'Đơn giá/giờ', dataIndex: 'pricePerHour', render: money },
              { title: 'Thành tiền', dataIndex: 'amount', render: money },
            ]}
          />

          <Divider orientation="left" plain>Giao dịch</Divider>
          <Table
            size="small"
            pagination={false}
            rowKey="id"
            dataSource={b.payments}
            locale={{ emptyText: 'Chưa có giao dịch' }}
            columns={[
              { title: 'Thời gian', render: (p) => dt(p.paidAt || p.createdAt) },
              { title: 'PT', dataIndex: 'method', render: (v) => METHOD[v] },
              { title: 'Số tiền', dataIndex: 'amount', render: money },
              { title: 'Trạng thái', dataIndex: 'status', render: (v, p) => <><TxnStatusTag value={v} />{p.verified && <Tag color="green">Đã xác minh</Tag>}</> },
              { title: 'Mã', render: (p) => <Typography.Text style={{ fontSize: 12 }} copyable>{p.receiptNo || p.txnRef}</Typography.Text> },
              {
                title: '',
                render: (p) => (
                  <Space>
                    {p.method === 'VNPAY' && <Button size="small" onClick={() => queryGateway(p)}>Kiểm tra</Button>}
                    {p.method !== 'VNPAY' && p.status === 'SUCCESS' && can('payments.manage') && <Button size="small" danger onClick={() => voidPayment(p)}>Hủy phiếu</Button>}
                  </Space>
                ),
              },
            ]}
          />

          <Divider orientation="left" plain>Lịch sử xử lý</Divider>
          <Timeline
            items={(b.logs || []).map((l) => ({
              children: (
                <div>
                  <b>{l.action}</b> {l.toStatus && <>→ {BOOKING_STATUS[l.toStatus]?.label}</>} <Typography.Text type="secondary">{dt(l.createdAt)}</Typography.Text>
                  {l.actor && <div style={{ fontSize: 12 }}>bởi {l.actor.fullName}</div>}
                  {l.reason && <div style={{ fontSize: 12, color: '#6b7280' }}>Lý do: {l.reason}</div>}
                </div>
              ),
            }))}
          />

          <CollectPaymentModal open={payOpen} booking={b} onClose={() => setPayOpen(false)} onDone={() => { setPayOpen(false); changed(); }} />
          <RescheduleModal open={resOpen} booking={b} onClose={() => setResOpen(false)} onDone={() => { setResOpen(false); changed(); }} />
        </>
      )}
    </Drawer>
  );
}

function CollectPaymentModal({ open, booking, onClose, onDone }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (open) form.setFieldsValue({ amount: booking.remaining, method: 'CASH', note: '' });
  }, [open, booking, form]);
  const submit = async (v) => {
    setLoading(true);
    try {
      const { data } = await api.post(`/admin/bookings/${booking.id}/payments`, v);
      message.success(`Đã thu ${money(v.amount)} — biên nhận ${data.payment.receiptNo}`);
      onDone();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };
  return (
    <Modal title={`Thu tiền đơn ${booking.code}`} open={open} onCancel={onClose} onOk={() => form.submit()} confirmLoading={loading} okText="Ghi nhận">
      <Alert type="info" showIcon message={`Tổng ${money(booking.total)} — đã trả ${money(booking.paidAmount)} — còn lại ${money(booking.remaining)}`} style={{ marginBottom: 16 }} />
      <Form form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="amount" label="Số tiền nhận" rules={[{ required: true }]}>
          <InputNumber min={1} max={booking.remaining} style={{ width: '100%' }} step={10000} formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')} parser={(v) => v.replace(/\./g, '')} addonAfter="đ" />
        </Form.Item>
        <Form.Item name="method" label="Phương thức">
          <Select options={[{ value: 'CASH', label: 'Tiền mặt' }, { value: 'BANK_TRANSFER', label: 'Chuyển khoản' }]} />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú">
          <Input />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function RescheduleModal({ open, booking, onClose, onDone }) {
  const { message } = App.useApp();
  const { courts } = useVenues();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (open) form.setFieldsValue({ courtId: booking.courtId, date: dayjs(booking.date), startTime: booking.startTime, durationMinutes: booking.durationMinutes, reason: '', keepPrice: false });
  }, [open, booking, form]);
  const courtId = Form.useWatch('courtId', form);
  const court = courts.find((c) => c.id === courtId);
  const submit = async (v) => {
    setLoading(true);
    try {
      await api.post(`/admin/bookings/${booking.id}/reschedule`, { ...v, date: v.date.format('YYYY-MM-DD') });
      message.success('Đã đổi lịch, khách sẽ nhận được thông báo');
      onDone();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };
  return (
    <Modal title={`Đổi lịch đơn ${booking.code}`} open={open} onCancel={onClose} onOk={() => form.submit()} confirmLoading={loading} okText="Lưu thay đổi">
      <Form form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="courtId" label="Sân" rules={[{ required: true }]}>
          <Select options={courts.filter((c) => c.status === 'ACTIVE').map((c) => ({ value: c.id, label: `${c.name} — ${c.venueName}` }))} />
        </Form.Item>
        <Space.Compact block>
          <Form.Item name="date" label="Ngày" rules={[{ required: true }]} style={{ width: '40%' }}>
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="startTime" label="Giờ bắt đầu" rules={[{ required: true }]} style={{ width: '30%' }}>
            <Select options={timeOptions(court?.openTime, court?.closeTime)} />
          </Form.Item>
          <Form.Item name="durationMinutes" label="Thời lượng" rules={[{ required: true }]} style={{ width: '30%' }}>
            <Select options={durationOptions()} />
          </Form.Item>
        </Space.Compact>
        <Form.Item name="reason" label="Lý do điều chỉnh" rules={[{ required: true, message: 'Nhập lý do' }]}>
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="keepPrice" label="Giá" initialValue={false}>
          <Select options={[{ value: false, label: 'Tính lại theo bảng giá hiện hành' }, { value: true, label: 'Giữ nguyên giá cũ' }]} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

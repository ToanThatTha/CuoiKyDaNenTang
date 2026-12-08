import { useEffect, useMemo, useState } from 'react';
import { App, Alert, DatePicker, Descriptions, Form, Input, Modal, Radio, Select, Space, Spin } from 'antd';
import dayjs from 'dayjs';
import api, { errMsg } from '../api/client';
import { useVenues } from '../api/hooks';
import { durationOptions, money, timeOptions } from '../utils/format';

/** NV02 — Tạo đơn đặt hộ khách tại quầy */
export default function CreateBookingModal({ open, onClose, onCreated, initial }) {
  const { message } = App.useApp();
  const { courts } = useVenues();
  const [form] = Form.useForm();
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customerOpts, setCustomerOpts] = useState([]);

  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue({ mode: 'guest', date: dayjs(), durationMinutes: 60, ...initial, ...(initial?.date ? { date: dayjs(initial.date) } : {}) });
      setQuote(null);
    }
  }, [open, initial, form]);

  const v = Form.useWatch([], form) || {};
  const court = courts.find((c) => c.id === v.courtId);

  useEffect(() => {
    if (!open || !v.courtId || !v.date || !v.startTime || !v.durationMinutes) return;
    const t = setTimeout(async () => {
      setQuoting(true);
      try {
        const { data } = await api.post('/admin/bookings/quote', {
          courtId: v.courtId, date: v.date.format('YYYY-MM-DD'), startTime: v.startTime, durationMinutes: v.durationMinutes, promoCode: v.promoCode || undefined, customerId: v.mode === 'member' ? v.customerId : undefined,
        });
        setQuote(data);
      } catch (e) {
        setQuote({ error: errMsg(e) });
      } finally {
        setQuoting(false);
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, v.courtId, v.date?.valueOf(), v.startTime, v.durationMinutes, v.promoCode, v.customerId, v.mode]);

  const searchCustomer = async (q) => {
    if (!q || q.length < 2) return;
    const { data } = await api.get('/admin/customers', { params: { q, pageSize: 10 } });
    setCustomerOpts(data.items.map((c) => ({ value: c.id, label: `${c.fullName} — ${c.phone || c.email}` })));
  };

  const submit = async (vals) => {
    setSaving(true);
    try {
      const body = {
        courtId: vals.courtId, date: vals.date.format('YYYY-MM-DD'), startTime: vals.startTime, durationMinutes: vals.durationMinutes, note: vals.note, promoCode: vals.promoCode || undefined,
        ...(vals.mode === 'member' ? { customerId: vals.customerId } : { guestName: vals.guestName, guestPhone: vals.guestPhone }),
      };
      const { data } = await api.post('/admin/bookings', body);
      message.success(`Đã tạo đơn ${data.code}`);
      onCreated?.(data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const courtOptions = useMemo(() => courts.filter((c) => c.status === 'ACTIVE').map((c) => ({ value: c.id, label: `${c.name} — ${c.venueName}` })), [courts]);

  return (
    <Modal title="Tạo đơn tại quầy" open={open} onCancel={onClose} onOk={() => form.submit()} okText="Tạo đơn" confirmLoading={saving} okButtonProps={{ disabled: !quote || quote.error || !quote.available }} width={620}>
      <Form form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="mode" label="Khách hàng">
          <Radio.Group options={[{ value: 'guest', label: 'Khách vãng lai' }, { value: 'member', label: 'Khách có tài khoản' }]} optionType="button" />
        </Form.Item>
        {v.mode === 'member' ? (
          <Form.Item name="customerId" label="Tìm khách (tên/SĐT/email)" rules={[{ required: true, message: 'Chọn khách hàng' }]}>
            <Select showSearch filterOption={false} onSearch={searchCustomer} options={customerOpts} placeholder="Nhập ít nhất 2 ký tự" />
          </Form.Item>
        ) : (
          <Space.Compact block>
            <Form.Item name="guestName" label="Tên khách" rules={[{ required: true, message: 'Nhập tên' }]} style={{ width: '55%' }}>
              <Input />
            </Form.Item>
            <Form.Item name="guestPhone" label="SĐT" rules={[{ required: true, message: 'Nhập SĐT' }]} style={{ width: '45%' }}>
              <Input />
            </Form.Item>
          </Space.Compact>
        )}
        <Form.Item name="courtId" label="Sân" rules={[{ required: true, message: 'Chọn sân' }]}>
          <Select options={courtOptions} showSearch optionFilterProp="label" />
        </Form.Item>
        <Space.Compact block>
          <Form.Item name="date" label="Ngày" rules={[{ required: true }]} style={{ width: '40%' }}>
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} disabledDate={(d) => d < dayjs().startOf('day')} />
          </Form.Item>
          <Form.Item name="startTime" label="Bắt đầu" rules={[{ required: true, message: 'Chọn giờ' }]} style={{ width: '30%' }}>
            <Select options={timeOptions(court?.openTime, court?.closeTime)} />
          </Form.Item>
          <Form.Item name="durationMinutes" label="Thời lượng" rules={[{ required: true }]} style={{ width: '30%' }}>
            <Select options={durationOptions()} />
          </Form.Item>
        </Space.Compact>
        <Space.Compact block>
          <Form.Item name="promoCode" label="Mã giảm giá" style={{ width: '40%' }}>
            <Input placeholder="VD: GIAM10" style={{ textTransform: 'uppercase' }} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú" style={{ width: '60%' }}>
            <Input />
          </Form.Item>
        </Space.Compact>
      </Form>
      <Spin spinning={quoting}>
        {quote?.error && <Alert type="error" showIcon message={quote.error} />}
        {quote && !quote.error && (
          <>
            {!quote.available && <Alert type="error" showIcon message={quote.reason || 'Khung giờ không còn trống'} style={{ marginBottom: 8 }} />}
            <Descriptions size="small" bordered column={2}>
              <Descriptions.Item label="Thời gian">{quote.startTime}–{quote.endTime}</Descriptions.Item>
              <Descriptions.Item label="Tạm tính">{money(quote.subtotal)}</Descriptions.Item>
              <Descriptions.Item label="Giảm">{money(quote.discount)}</Descriptions.Item>
              <Descriptions.Item label="Tổng"><b>{money(quote.total)}</b></Descriptions.Item>
              <Descriptions.Item label="Chi tiết" span={2}>
                {quote.segments.map((s) => `${s.from}–${s.to}: ${money(s.pricePerHour)}/h`).join(' · ')}
              </Descriptions.Item>
            </Descriptions>
          </>
        )}
      </Spin>
    </Modal>
  );
}

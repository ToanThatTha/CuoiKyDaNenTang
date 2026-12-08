import { useState } from 'react';
import { App, Button, Card, Checkbox, Col, DatePicker, Form, Input, InputNumber, Modal, Row, Select, Space, Switch, Table, Tag, TimePicker, Tabs } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { errMsg } from '../api/client';
import { useFetch, useVenues } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DOW, money } from '../utils/format';

/** QL04 — Bảng giá theo sân, ngày trong tuần, khung giờ; ngày lễ */
export default function Pricing() {
  return (
    <>
      <div className="page-header"><h2>Bảng giá</h2></div>
      <Tabs items={[{ key: 'rules', label: 'Quy tắc giá', children: <Rules /> }, { key: 'preview', label: 'Xem trước giá theo ngày', children: <Preview /> }, { key: 'holidays', label: 'Ngày lễ', children: <Holidays /> }]} />
    </>
  );
}

function Rules() {
  const { message, modal } = App.useApp();
  const { venues } = useVenues();
  const [venueId, setVenueId] = useState();
  const vId = venueId ?? venues[0]?.id;
  const { data, loading, reload } = useFetch(vId ? '/admin/price-rules' : null, { venueId: vId });
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();
  const venue = venues.find((v) => v.id === vId);

  const open = (r) => {
    setEditing(r || {});
    form.resetFields();
    form.setFieldsValue(
      r
        ? { ...r, courtId: r.courtId ?? 0, hours: [dayjs(r.startTime, 'HH:mm'), dayjs(r.endTime, 'HH:mm')] }
        : { daysOfWeek: [1, 2, 3, 4, 5], isPeak: false, applyOnHoliday: false, priority: 0, active: true, courtId: 0, hours: [dayjs(venue?.openTime || '06:00', 'HH:mm'), dayjs(venue?.closeTime || '22:00', 'HH:mm')] }
    );
  };
  const save = async ({ hours, ...v }) => {
    const body = { ...v, courtId: v.courtId || null, venueId: vId, startTime: hours[0].format('HH:mm'), endTime: hours[1].format('HH:mm') === '00:00' ? '24:00' : hours[1].format('HH:mm') };
    try {
      if (editing.id) await api.put(`/admin/price-rules/${editing.id}`, body);
      else await api.post('/admin/price-rules', body);
      message.success('Đã lưu. Các đơn đã đặt giữ nguyên giá đã chốt.');
      setEditing(null);
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const del = (r) => modal.confirm({ title: `Xóa "${r.name}"?`, okButtonProps: { danger: true }, onOk: async () => { await api.delete(`/admin/price-rules/${r.id}`); reload(); } });

  return (
    <Card>
      <div className="toolbar">
        {venues.length > 1 && <Select style={{ width: 240 }} value={vId} onChange={setVenueId} options={venues.map((v) => ({ value: v.id, label: v.name }))} />}
        <Button type="primary" icon={<PlusOutlined />} onClick={() => open()}>Thêm quy tắc</Button>
      </div>
      <p style={{ color: '#6b7280', fontSize: 13 }}>
        Cách chọn giá cho mỗi khung 30 phút: ngày lễ dùng quy tắc "Chỉ ngày lễ"; ngày thường dùng quy tắc theo thứ. Quy tắc gắn với sân cụ thể được ưu tiên hơn quy tắc chung, sau đó tới độ ưu tiên cao hơn.
      </p>
      <Table rowKey="id" loading={loading} dataSource={data} scroll={{ x: 900 }} pagination={false} columns={[
        { title: 'Tên', dataIndex: 'name', render: (v, r) => <>{v} {r.isPeak && <Tag color="orange">Cao điểm</Tag>}{r.applyOnHoliday && <Tag color="red">Ngày lễ</Tag>}</> },
        { title: 'Áp dụng sân', render: (r) => r.court?.name || 'Tất cả sân' },
        { title: 'Ngày', dataIndex: 'daysOfWeek', render: (d, r) => (r.applyOnHoliday ? 'Ngày lễ' : d.map((x) => DOW[x]).join(', ')) },
        { title: 'Khung giờ', render: (r) => `${r.startTime}–${r.endTime}` },
        { title: 'Giá/giờ', dataIndex: 'pricePerHour', render: money, align: 'right' },
        { title: 'Ưu tiên', dataIndex: 'priority' },
        { title: 'Bật', dataIndex: 'active', render: (v) => (v ? <Tag color="green">Bật</Tag> : <Tag>Tắt</Tag>) },
        { title: '', render: (r) => <Space><Button size="small" onClick={() => open(r)}>Sửa</Button><Button size="small" danger onClick={() => del(r)}>Xóa</Button></Space> },
      ]} />
      <Modal title={editing?.id ? 'Sửa quy tắc giá' : 'Thêm quy tắc giá'} open={!!editing} onCancel={() => setEditing(null)} onOk={() => form.submit()} width={620}>
        <Form form={form} layout="vertical" onFinish={save}>
          <Row gutter={12}>
            <Col span={14}><Form.Item name="name" label="Tên quy tắc" rules={[{ required: true }]}><Input placeholder="VD: Giờ cao điểm ngày thường" /></Form.Item></Col>
            <Col span={10}><Form.Item name="courtId" label="Áp dụng cho"><Select options={[{ value: 0, label: 'Tất cả sân' }, ...(venue?.courts || []).map((c) => ({ value: c.id, label: c.name }))]} /></Form.Item></Col>
            <Col span={24}><Form.Item name="daysOfWeek" label="Ngày trong tuần" rules={[{ required: true }]}><Checkbox.Group options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: DOW[d] }))} /></Form.Item></Col>
            <Col span={12}><Form.Item name="hours" label="Khung giờ" rules={[{ required: true }]}><TimePicker.RangePicker format="HH:mm" minuteStep={30} style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={12}><Form.Item name="pricePerHour" label="Giá / giờ" rules={[{ required: true }]}><InputNumber min={0} step={5000} style={{ width: '100%' }} addonAfter="đ" formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')} parser={(v) => v.replace(/\./g, '')} /></Form.Item></Col>
            <Col span={6}><Form.Item name="isPeak" label="Cao điểm" valuePropName="checked"><Switch /></Form.Item></Col>
            <Col span={6}><Form.Item name="applyOnHoliday" label="Chỉ ngày lễ" valuePropName="checked"><Switch /></Form.Item></Col>
            <Col span={6}><Form.Item name="priority" label="Ưu tiên"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={6}><Form.Item name="active" label="Bật" valuePropName="checked"><Switch /></Form.Item></Col>
          </Row>
        </Form>
      </Modal>
    </Card>
  );
}

function Preview() {
  const { courts } = useVenues();
  const [courtId, setCourtId] = useState();
  const [date, setDate] = useState(dayjs());
  const cId = courtId ?? courts[0]?.id;
  const { data, loading } = useFetch(cId ? '/admin/price-preview' : null, { courtId: cId, date: date.format('YYYY-MM-DD') });
  const rows = data ? Object.entries(data.prices).map(([m, p]) => ({ m: Number(m), ...p })) : [];
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return (
    <Card>
      <div className="toolbar">
        <Select style={{ width: 260 }} value={cId} onChange={setCourtId} options={courts.map((c) => ({ value: c.id, label: `${c.name} — ${c.venueName}` }))} />
        <DatePicker value={date} onChange={(d) => d && setDate(d)} format="DD/MM/YYYY" allowClear={false} />
        {data?.holiday && <Tag color="red">Ngày lễ</Tag>}
      </div>
      <Table size="small" loading={loading} rowKey="m" dataSource={rows} pagination={false} columns={[
        { title: 'Khung', render: (r) => `${fmt(r.m)}–${fmt(r.m + 30)}` },
        { title: 'Quy tắc', render: (r) => r.ruleName || <Tag color="red">Chưa có giá</Tag> },
        { title: 'Giá/giờ', render: (r) => (r.pricePerHour != null ? money(r.pricePerHour) : '') },
        { title: '', render: (r) => r.isPeak && <Tag color="orange">Cao điểm</Tag> },
      ]} />
    </Card>
  );
}

/** Ngày lễ: toàn hệ thống (quản trị hệ thống) hoặc riêng cơ sở (quản lý cơ sở) */
function Holidays() {
  const { message } = App.useApp();
  const { isAdmin } = useAuth();
  const { venues } = useVenues();
  const { data, loading, reload } = useFetch('/admin/holidays');
  const [form] = Form.useForm();
  const add = async (v) => {
    try {
      await api.post('/admin/holidays', { date: v.date.format('YYYY-MM-DD'), name: v.name, ...(isAdmin ? { venueId: v.venueId ?? null } : {}) });
      form.resetFields();
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const remove = async (h) => {
    try {
      await api.delete(`/admin/holidays/${h.id}`);
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  return (
    <Card>
      <Form form={form} layout="inline" onFinish={add} style={{ marginBottom: 16, rowGap: 8 }}>
        <Form.Item name="date" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" /></Form.Item>
        <Form.Item name="name" rules={[{ required: true }]}><Input placeholder="Tên ngày lễ" /></Form.Item>
        {isAdmin && (
          <Form.Item name="venueId">
            <Select allowClear placeholder="Toàn hệ thống" style={{ width: 200 }} options={venues.map((v) => ({ value: v.id, label: v.name }))} />
          </Form.Item>
        )}
        <Button type="primary" htmlType="submit">Thêm</Button>
      </Form>
      <Table rowKey="id" loading={loading} dataSource={data} pagination={false} columns={[
        { title: 'Ngày', dataIndex: 'date', render: (d) => dayjs(d).format('DD/MM/YYYY (ddd)') },
        { title: 'Tên', dataIndex: 'name' },
        { title: 'Phạm vi', render: (h) => (h.venueId ? h.venue?.name : <Tag>Toàn hệ thống</Tag>) },
        { title: '', render: (h) => (isAdmin || h.venueId) && <Button size="small" danger onClick={() => remove(h)}>Xóa</Button> },
      ]} />
    </Card>
  );
}

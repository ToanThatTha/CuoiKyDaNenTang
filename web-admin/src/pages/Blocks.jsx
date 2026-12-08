import { useState } from 'react';
import { App, Button, Card, DatePicker, Form, Input, List, Modal, Select, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { errMsg } from '../api/client';
import { useFetch, useVenues } from '../api/hooks';
import { dt } from '../utils/format';

const TYPES = { MAINTENANCE: { label: 'Bảo trì', color: 'orange' }, EVENT: { label: 'Sự kiện', color: 'blue' }, OTHER: { label: 'Khác', color: 'default' } };

/** QL03 — Khóa sân khi bảo trì/sự kiện, kiểm tra xung đột trước khi lưu */
export default function Blocks() {
  const { message, modal } = App.useApp();
  const { courts } = useVenues();
  const { data, loading, reload } = useFetch('/admin/blocks');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const submit = async (v, conflictAction = 'abort') => {
    const body = {
      courtIds: v.courtIds, type: v.type, reason: v.reason, conflictAction,
      startDate: v.range[0].format('YYYY-MM-DD'), startTime: v.range[0].format('HH:mm'),
      endDate: v.range[1].format('YYYY-MM-DD'), endTime: v.range[1].format('HH:mm'),
    };
    try {
      const { data: r } = await api.post('/admin/blocks', body);
      message.success(r.cancelledBookings.length ? `Đã khóa sân và hủy ${r.cancelledBookings.length} đơn (đã thông báo khách)` : 'Đã khóa sân');
      setOpen(false);
      reload();
    } catch (e) {
      if (e.response?.data?.code === 'SCHEDULE_CONFLICT') {
        const affected = e.response.data.details.affected;
        modal.confirm({
          title: e.response.data.message,
          width: 600,
          content: (
            <>
              <List size="small" dataSource={affected} renderItem={(b) => <List.Item>{b.code} — {b.court.name} {b.startTime}–{b.endTime} {b.date} — {b.customerName} {b.paidAmount > 0 && <Tag color="red">Đã thanh toán</Tag>}</List.Item>} />
              <p>Bạn có thể hủy các đơn này (khách được thông báo) rồi khóa sân, hoặc quay lại đổi lịch từng đơn trước.</p>
            </>
          ),
          okText: 'Hủy các đơn & khóa sân',
          okButtonProps: { danger: true },
          onOk: () => submit(v, 'cancel'),
        });
        return;
      }
      message.error(errMsg(e));
    }
  };

  const remove = async (b) => {
    await api.delete(`/admin/blocks/${b.id}`);
    message.success('Đã mở khóa');
    reload();
  };

  return (
    <>
      <div className="page-header">
        <h2>Khóa sân (bảo trì / sự kiện)</h2>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setOpen(true); }}>Khóa sân</Button>
      </div>
      <Card>
        <Table rowKey="id" loading={loading} dataSource={data} scroll={{ x: 800 }} columns={[
          { title: 'Sân', render: (b) => `${b.court.name} — ${b.court.venue.name}` },
          { title: 'Loại', dataIndex: 'type', render: (t) => <Tag color={TYPES[t].color}>{TYPES[t].label}</Tag> },
          { title: 'Từ', dataIndex: 'startAt', render: dt },
          { title: 'Đến', dataIndex: 'endAt', render: dt },
          { title: 'Lý do', dataIndex: 'reason' },
          { title: 'Người tạo', render: (b) => b.createdBy?.fullName },
          { title: '', render: (b) => <Button size="small" onClick={() => remove(b)}>Mở khóa</Button> },
        ]} />
      </Card>
      <Modal title="Khóa sân" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} okText="Kiểm tra & lưu">
        <Form form={form} layout="vertical" onFinish={(v) => submit(v)} initialValues={{ type: 'MAINTENANCE' }}>
          <Form.Item name="courtIds" label="Sân" rules={[{ required: true, message: 'Chọn sân' }]}>
            <Select mode="multiple" options={courts.map((c) => ({ value: c.id, label: `${c.name} — ${c.venueName}` }))} />
          </Form.Item>
          <Form.Item name="type" label="Loại"><Select options={Object.entries(TYPES).map(([k, t]) => ({ value: k, label: t.label }))} /></Form.Item>
          <Form.Item name="range" label="Thời gian" rules={[{ required: true }]}>
            <DatePicker.RangePicker showTime={{ format: 'HH:mm', minuteStep: 30 }} format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} disabledDate={(d) => d < dayjs().startOf('day')} />
          </Form.Item>
          <Form.Item name="reason" label="Lý do" rules={[{ required: true, message: 'Nhập lý do' }]}><Input /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

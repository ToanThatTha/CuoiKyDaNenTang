import { useState } from 'react';
import { App, Button, Card, Col, DatePicker, Form, Input, InputNumber, Modal, Progress, Row, Select, Space, Switch, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { errMsg } from '../api/client';
import { useFetch, useVenues } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { money, d } from '../utils/format';

/** QL04 — Mã giảm giá: thời hạn, điều kiện, số lượt, mức giảm */
export default function Promotions() {
  const { message, modal } = App.useApp();
  const { isAdmin } = useAuth();
  const { venues } = useVenues();
  const { data, loading, reload } = useFetch('/admin/promotions');
  // Mã toàn hệ thống (venueId = null) chỉ quản trị hệ thống sửa; quản lý cơ sở chỉ sửa mã của cơ sở mình
  const editable = (p) => isAdmin || p.venueId != null;
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();
  const type = Form.useWatch('discountType', form);

  const open = (p) => {
    setEditing(p || {});
    form.resetFields();
    form.setFieldsValue(p ? { ...p, range: [dayjs(p.startDate), dayjs(p.endDate)] } : { discountType: 'PERCENT', minOrderValue: 0, perUserLimit: 1, active: true, range: [dayjs(), dayjs().add(30, 'day')] });
  };
  const save = async ({ range, ...v }) => {
    const body = { ...v, ...(isAdmin ? { venueId: v.venueId ?? null } : {}), startDate: range[0].format('YYYY-MM-DD'), endDate: range[1].format('YYYY-MM-DD'), maxDiscount: v.maxDiscount || null, usageLimit: v.usageLimit || null, perUserLimit: v.perUserLimit || null };
    try {
      if (editing.id) await api.put(`/admin/promotions/${editing.id}`, body);
      else await api.post('/admin/promotions', body);
      message.success('Đã lưu');
      setEditing(null);
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const del = (p) => modal.confirm({ title: `Xóa mã ${p.code}?`, onOk: async () => { const { data: r } = await api.delete(`/admin/promotions/${p.id}`); message.info(r.message || 'Đã xóa'); reload(); } });

  const state = (p) => {
    const now = dayjs();
    if (!p.active) return <Tag>Tắt</Tag>;
    if (now.isBefore(p.startDate)) return <Tag color="blue">Sắp diễn ra</Tag>;
    if (now.isAfter(p.endDate)) return <Tag>Hết hạn</Tag>;
    if (p.usageLimit && p.usedCount >= p.usageLimit) return <Tag color="red">Hết lượt</Tag>;
    return <Tag color="green">Đang áp dụng</Tag>;
  };

  return (
    <>
      <div className="page-header"><h2>Khuyến mãi</h2><Button type="primary" icon={<PlusOutlined />} onClick={() => open()}>Tạo mã</Button></div>
      <Card>
        <Table rowKey="id" loading={loading} dataSource={data} scroll={{ x: 900 }} columns={[
          { title: 'Mã', dataIndex: 'code', render: (v) => <Tag color="green" style={{ fontSize: 14 }}>{v}</Tag> },
          { title: 'Tên', dataIndex: 'name' },
          { title: 'Mức giảm', render: (p) => (p.discountType === 'PERCENT' ? `${p.discountValue}%${p.maxDiscount ? ` (tối đa ${money(p.maxDiscount)})` : ''}` : money(p.discountValue)) },
          { title: 'Đơn tối thiểu', dataIndex: 'minOrderValue', render: money },
          { title: 'Thời hạn', render: (p) => `${d(p.startDate)} – ${d(p.endDate)}` },
          { title: 'Đã dùng', render: (p) => (p.usageLimit ? <Progress size="small" percent={Math.round((p.usedCount / p.usageLimit) * 100)} format={() => `${p.usedCount}/${p.usageLimit}`} /> : p.usedCount) },
          { title: 'Trạng thái', render: state },
          { title: 'Phạm vi', render: (p) => (p.venueId ? p.venue?.name : <Tag>Toàn hệ thống</Tag>) },
          { title: '', render: (p) => editable(p) && <Space><Button size="small" onClick={() => open(p)}>Sửa</Button><Button size="small" danger onClick={() => del(p)}>Xóa</Button></Space> },
        ]} />
      </Card>
      <Modal title={editing?.id ? 'Sửa mã giảm giá' : 'Tạo mã giảm giá'} open={!!editing} onCancel={() => setEditing(null)} onOk={() => form.submit()} width={640}>
        <Form form={form} layout="vertical" onFinish={save}>
          <Row gutter={12}>
            {isAdmin && (
              <Col span={24}>
                <Form.Item name="venueId" label="Áp dụng cho">
                  <Select allowClear placeholder="Toàn hệ thống (mọi cơ sở)" options={venues.map((v) => ({ value: v.id, label: v.name }))} />
                </Form.Item>
              </Col>
            )}
            <Col span={8}><Form.Item name="code" label="Mã" rules={[{ required: true }]}><Input style={{ textTransform: 'uppercase' }} /></Form.Item></Col>
            <Col span={16}><Form.Item name="name" label="Tên chương trình" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="discountType" label="Loại giảm"><Select options={[{ value: 'PERCENT', label: 'Phần trăm' }, { value: 'FIXED', label: 'Số tiền' }]} /></Form.Item></Col>
            <Col span={8}><Form.Item name="discountValue" label={type === 'PERCENT' ? 'Giảm (%)' : 'Giảm (đ)'} rules={[{ required: true }]}><InputNumber min={1} max={type === 'PERCENT' ? 100 : undefined} style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="maxDiscount" label="Giảm tối đa (đ)"><InputNumber min={0} style={{ width: '100%' }} disabled={type !== 'PERCENT'} /></Form.Item></Col>
            <Col span={8}><Form.Item name="minOrderValue" label="Đơn tối thiểu (đ)"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="usageLimit" label="Tổng số lượt"><InputNumber min={1} style={{ width: '100%' }} placeholder="Không giới hạn" /></Form.Item></Col>
            <Col span={8}><Form.Item name="perUserLimit" label="Lượt / khách"><InputNumber min={1} style={{ width: '100%' }} placeholder="Không giới hạn" /></Form.Item></Col>
            <Col span={16}><Form.Item name="range" label="Thời hạn áp dụng" rules={[{ required: true }]}><DatePicker.RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="active" label="Kích hoạt" valuePropName="checked"><Switch /></Form.Item></Col>
            <Col span={24}><Form.Item name="description" label="Mô tả / điều kiện"><Input.TextArea rows={2} /></Form.Item></Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
}

import { useState } from 'react';
import { App, Button, Card, Col, Form, Image, Input, InputNumber, Modal, Row, Select, Space, Table, Tag, TimePicker, Upload, Typography, Alert, List } from 'antd';
import { EditOutlined, PlusOutlined, UploadOutlined, EnvironmentOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { errMsg, fileUrl } from '../api/client';
import { useFetch } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { CourtStatusTag } from '../components/Tags';
import { COURT_STATUS } from '../utils/format';

/** Hiển thị danh sách đơn bị ảnh hưởng khi API trả 409 SCHEDULE_CONFLICT */
export function confirmConflict(modal, e, onForce) {
  const affected = e?.response?.data?.details?.affected || [];
  modal.confirm({
    title: e.response.data.message,
    width: 560,
    content: (
      <List size="small" dataSource={affected} renderItem={(b) => <List.Item>{b.code} — {b.court?.name} {b.startTime}–{b.endTime} {b.date} — {b.customerName}</List.Item>} />
    ),
    okText: 'Vẫn lưu',
    onOk: onForce,
  });
}

/** QL02 — Quản lý cơ sở & sân */
export default function Venues() {
  const { message, modal } = App.useApp();
  const { isAdmin } = useAuth();
  const { data, loading, reload } = useFetch('/admin/venues');
  const [venueModal, setVenueModal] = useState(null);
  const [courtModal, setCourtModal] = useState(null);
  const [vf] = Form.useForm();
  const [cf] = Form.useForm();

  const openVenue = (v) => {
    setVenueModal(v || {});
    vf.resetFields();
    vf.setFieldsValue(v ? { ...v, hours: [dayjs(v.openTime, 'HH:mm'), dayjs(v.closeTime, 'HH:mm')], amenities: v.amenities || [] } : { status: 'ACTIVE', city: 'Đà Nẵng', hours: [dayjs('06:00', 'HH:mm'), dayjs('22:00', 'HH:mm')], amenities: [] });
  };
  const saveVenue = async (vals, force = false) => {
    const { hours, ...rest } = vals;
    const body = { ...rest, openTime: hours[0].format('HH:mm'), closeTime: hours[1].format('HH:mm'), force };
    try {
      if (venueModal.id) await api.put(`/admin/venues/${venueModal.id}`, body);
      else await api.post('/admin/venues', body);
      message.success('Đã lưu cơ sở');
      setVenueModal(null);
      reload();
    } catch (e) {
      if (e.response?.data?.code === 'SCHEDULE_CONFLICT') return confirmConflict(modal, e, () => saveVenue(vals, true));
      message.error(errMsg(e));
    }
  };
  const openCourt = (venue, c) => {
    setCourtModal({ venue, court: c });
    cf.resetFields();
    cf.setFieldsValue(c || { status: 'ACTIVE', courtType: 'Thảm PVC' });
  };
  const saveCourt = async (vals, force = false) => {
    try {
      if (courtModal.court) await api.put(`/admin/courts/${courtModal.court.id}`, { ...vals, force });
      else await api.post('/admin/courts', { ...vals, venueId: courtModal.venue.id });
      message.success('Đã lưu sân');
      setCourtModal(null);
      reload();
    } catch (e) {
      if (e.response?.data?.code === 'SCHEDULE_CONFLICT') return confirmConflict(modal, e, () => saveCourt(vals, true));
      message.error(errMsg(e));
    }
  };
  const deleteCourt = (c) =>
    modal.confirm({
      title: `Xóa ${c.name}?`,
      content: 'Chỉ xóa được sân chưa từng có đơn. Sân đã có lịch sử nên chuyển sang "Ngừng hoạt động".',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.delete(`/admin/courts/${c.id}`);
          message.success('Đã xóa');
          reload();
        } catch (e) {
          message.error(errMsg(e));
        }
      },
    });
  const uploadImages = async (venue, files) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    try {
      await api.post(`/admin/venues/${venue.id}/images`, fd);
      message.success('Đã tải ảnh');
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const removeImage = async (venue, url) => {
    await api.put(`/admin/venues/${venue.id}`, { images: venue.images.filter((i) => i !== url) });
    reload();
  };

  return (
    <>
      <div className="page-header">
        <h2>Cơ sở & sân</h2>
        {isAdmin && <Button type="primary" icon={<PlusOutlined />} onClick={() => openVenue()}>Thêm cơ sở</Button>}
      </div>
      {(data || []).map((v) => (
        <Card key={v.id} loading={loading} style={{ marginBottom: 16 }}
          title={<Space wrap>{v.name} <Tag color={v.status === 'ACTIVE' ? 'green' : 'default'}>{v.status === 'ACTIVE' ? 'Hoạt động' : 'Ngừng'}</Tag><Typography.Text type="secondary" style={{ fontWeight: 400 }}>{v.openTime}–{v.closeTime}</Typography.Text></Space>}
          extra={<Button icon={<EditOutlined />} onClick={() => openVenue(v)}>Sửa</Button>}>
          <Row gutter={16}>
            <Col xs={24} md={10}>
              <p><EnvironmentOutlined /> {v.address}</p>
              <p>👤 Quản lý: {v.managers?.length ? v.managers.map((m) => `${m.fullName} (${m.email})`).join(', ') : <Tag color="red">Chưa có — tạo ở trang Nhân viên</Tag>}</p>
              <p>📞 {v.phone} {v.latitude != null && <Typography.Text type="secondary"> · ({v.latitude}, {v.longitude}) <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${v.latitude},${v.longitude}`}>Xem bản đồ</a></Typography.Text>}</p>
              <p>{(v.amenities || []).map((a) => <Tag key={a}>{a}</Tag>)}</p>
              <Space wrap>
                {(v.images || []).map((url) => (
                  <div key={url} style={{ position: 'relative' }}>
                    <Image src={fileUrl(url)} width={90} height={64} style={{ objectFit: 'cover', borderRadius: 6 }} />
                    <Button size="small" danger style={{ position: 'absolute', top: 2, right: 2, padding: '0 4px', height: 18, fontSize: 10 }} onClick={() => removeImage(v, url)}>x</Button>
                  </div>
                ))}
                <Upload multiple accept="image/*" showUploadList={false} beforeUpload={(f, list) => { if (f === list[list.length - 1]) uploadImages(v, list); return false; }}>
                  <Button icon={<UploadOutlined />}>Ảnh</Button>
                </Upload>
              </Space>
            </Col>
            <Col xs={24} md={14}>
              <Table size="small" rowKey="id" pagination={false} dataSource={v.courts}
                title={() => <Button size="small" icon={<PlusOutlined />} onClick={() => openCourt(v)}>Thêm sân</Button>}
                columns={[
                  { title: 'Sân', dataIndex: 'name', render: (t) => <b>{t}</b> },
                  { title: 'Loại', dataIndex: 'courtType' },
                  { title: 'Trạng thái', dataIndex: 'status', render: (s) => <CourtStatusTag value={s} /> },
                  { title: '', render: (c) => <Space><Button size="small" onClick={() => openCourt(v, c)}>Sửa</Button><Button size="small" danger onClick={() => deleteCourt(c)}>Xóa</Button></Space> },
                ]} />
            </Col>
          </Row>
        </Card>
      ))}

      <Modal title={venueModal?.id ? 'Sửa cơ sở' : 'Thêm cơ sở'} open={!!venueModal} onCancel={() => setVenueModal(null)} onOk={() => vf.submit()} width={720}>
        <Form form={vf} layout="vertical" onFinish={(v) => saveVenue(v)}>
          <Row gutter={12}>
            <Col span={16}><Form.Item name="name" label="Tên cơ sở" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="phone" label="Điện thoại"><Input /></Form.Item></Col>
            <Col span={24}><Form.Item name="address" label="Địa chỉ" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="district" label="Quận/Huyện"><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="city" label="Tỉnh/TP"><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="hours" label="Giờ hoạt động" rules={[{ required: true }]}><TimePicker.RangePicker format="HH:mm" minuteStep={30} style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="latitude" label="Vĩ độ (lat)"><InputNumber style={{ width: '100%' }} step={0.0001} /></Form.Item></Col>
            <Col span={8}><Form.Item name="longitude" label="Kinh độ (lng)"><InputNumber style={{ width: '100%' }} step={0.0001} /></Form.Item></Col>
            {isAdmin && <Col span={8}><Form.Item name="status" label="Trạng thái"><Select options={[{ value: 'ACTIVE', label: 'Hoạt động' }, { value: 'INACTIVE', label: 'Ngừng hoạt động' }]} /></Form.Item></Col>}
            <Col span={24}><Alert type="info" showIcon style={{ marginBottom: 12 }} message="Lấy tọa độ: mở Google Maps, nhấp chuột phải vào vị trí sân → bấm vào dòng tọa độ để sao chép." /></Col>
            <Col span={24}><Form.Item name="amenities" label="Tiện ích"><Select mode="tags" options={['Wifi', 'Gửi xe', 'Nước uống', 'Máy lạnh', 'Phòng thay đồ', 'Cho thuê vợt', 'Căng tin'].map((a) => ({ value: a }))} /></Form.Item></Col>
            <Col span={24}><Form.Item name="description" label="Mô tả"><Input.TextArea rows={2} /></Form.Item></Col>
            <Col span={24}><Form.Item name="rules" label="Nội quy"><Input.TextArea rows={3} /></Form.Item></Col>
          </Row>
        </Form>
      </Modal>

      <Modal title={courtModal?.court ? 'Sửa sân' : `Thêm sân — ${courtModal?.venue?.name}`} open={!!courtModal} onCancel={() => setCourtModal(null)} onOk={() => cf.submit()}>
        <Form form={cf} layout="vertical" onFinish={(v) => saveCourt(v)}>
          <Form.Item name="name" label="Tên sân" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="courtType" label="Loại mặt sân"><Input /></Form.Item>
          <Form.Item name="description" label="Mô tả"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="status" label="Trạng thái"><Select options={Object.entries(COURT_STATUS).map(([k, s]) => ({ value: k, label: s.label }))} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

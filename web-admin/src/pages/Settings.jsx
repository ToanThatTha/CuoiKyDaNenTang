import { useEffect } from 'react';
import { Alert, App, Button, Card, Checkbox, Col, Form, Input, InputNumber, Row, Spin, Switch, Tabs, Upload, Image } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import api, { errMsg, fileUrl } from '../api/client';
import { useFetch } from '../api/hooks';

/** QL09 — Cấu hình hệ thống; QL03 — quy tắc đặt trước tối thiểu/tối đa */
export default function Settings() {
  const { data, loading, reload } = useFetch('/admin/settings');
  const { data: perm } = useFetch('/admin/permissions');
  if (loading || !data) return <Spin />;
  return (
    <>
      <div className="page-header"><h2>{data.scope === 'VENUE' ? `Cấu hình — ${data.venue?.name ?? ''}` : 'Cấu hình hệ thống'}</h2></div>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={
          data.scope === 'VENUE'
            ? 'Các thay đổi ở đây chỉ áp dụng cho cơ sở của bạn. Tên, địa chỉ, hình ảnh cơ sở sửa ở trang "Cơ sở & sân".'
            : 'Đây là cấu hình mặc định cho toàn hệ thống. Mỗi cơ sở có thể tự ghi đè quy tắc đặt sân, thông báo, hướng dẫn và quyền nhân viên.'
        }
      />
      <Tabs items={[
        ...(data.scope === 'SYSTEM' ? [{ key: 'facility', label: 'Thương hiệu hệ thống', children: <Section k="facility" data={data.facility} reload={reload} render={(form) => <FacilityFields form={form} />} /> }] : []),
        { key: 'booking', label: 'Quy tắc đặt sân', children: <Section k="booking" data={data.booking} reload={reload} render={() => <BookingFields />} /> },
        { key: 'notification', label: 'Thông báo', children: <Section k="notification" data={data.notification} reload={reload} render={() => <NotificationFields />} /> },
        { key: 'guide', label: 'Nội dung hướng dẫn', children: <Section k="guide" data={data.guide} reload={reload} render={() => <GuideFields />} /> },
        { key: 'roles', label: 'Quyền theo vai trò', children: perm && <Section k="rolePermissions" data={data.rolePermissions} reload={reload} render={() => (
          <Form.Item name="STAFF" label="Quyền mặc định của vai trò Nhân viên (tài khoản không gán quyền theo nhiệm vụ)">
            <Checkbox.Group style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 6 }} options={Object.entries(perm.permissions).map(([k, l]) => ({ value: k, label: l }))} />
          </Form.Item>
        )} /> },
      ]} />
    </>
  );
}

function Section({ k, data, reload, render }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  useEffect(() => form.setFieldsValue(data), [data, form]);
  const save = async (v) => {
    try {
      await api.put(`/admin/settings/${k}`, v);
      message.success('Đã lưu cấu hình');
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  return (
    <Card>
      <Form form={form} layout="vertical" onFinish={save}>
        {render(form)}
        <Button type="primary" htmlType="submit">Lưu</Button>
      </Form>
    </Card>
  );
}

function FacilityFields({ form }) {
  const { message } = App.useApp();
  const logo = Form.useWatch('logoUrl', form);
  const upload = async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post('/admin/uploads', fd);
      form.setFieldValue('logoUrl', data.url);
    } catch (e) {
      message.error(errMsg(e));
    }
    return false;
  };
  return (
    <Row gutter={12}>
      <Col xs={24} md={12}><Form.Item name="name" label="Tên hệ thống / thương hiệu"><Input /></Form.Item></Col>
      <Col xs={24} md={12}><Form.Item name="phone" label="Hotline"><Input /></Form.Item></Col>
      <Col xs={24} md={12}><Form.Item name="address" label="Địa chỉ trụ sở"><Input /></Form.Item></Col>
      <Col xs={24} md={12}><Form.Item name="email" label="Email liên hệ"><Input /></Form.Item></Col>
      <Col span={24}>
        <Form.Item name="logoUrl" label="Logo / hình ảnh cơ sở">
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {logo && <Image src={fileUrl(logo)} width={80} />}
            <Upload accept="image/*" showUploadList={false} beforeUpload={upload}><Button icon={<UploadOutlined />}>Tải ảnh</Button></Upload>
          </div>
        </Form.Item>
      </Col>
    </Row>
  );
}

const num = (name, label, extra) => <Col xs={24} md={8} key={name}><Form.Item name={name} label={label} extra={extra}><InputNumber style={{ width: '100%' }} /></Form.Item></Col>;
const sw = (name, label) => <Col xs={24} md={8} key={name}><Form.Item name={name} label={label} valuePropName="checked"><Switch /></Form.Item></Col>;

function BookingFields() {
  return (
    <Row gutter={12}>
      {num('minAdvanceMinutes', 'Đặt trước tối thiểu (phút)')}
      {num('maxAdvanceDays', 'Đặt trước tối đa (ngày)')}
      {num('slotMinutes', 'Bước khung giờ (phút)', '15 / 30 / 60')}
      {num('minDurationMinutes', 'Thời lượng tối thiểu (phút)')}
      {num('maxDurationMinutes', 'Thời lượng tối đa (phút)')}
      {num('depositPercent', 'Tiền cọc (% tổng tiền)', '0 = không yêu cầu cọc')}
      {num('cancelBeforeMinutes', 'Khách tự hủy trước giờ chơi (phút)')}
      {num('pendingExpireMinutes', 'Hết hạn giao dịch online (phút)')}
      {sw('requireConfirm', 'Đơn từ app cần nhân viên xác nhận')}
      {sw('autoConfirmOnlinePaid', 'Tự xác nhận khi đã thanh toán online')}
    </Row>
  );
}

function NotificationFields() {
  return (
    <Row gutter={12}>
      {num('reminderMinutesBefore', 'Nhắc lịch trước giờ chơi (phút)')}
      {sw('notifyBookingCreated', 'Báo khi đặt sân thành công')}
      {sw('notifyStatusChanged', 'Báo khi xác nhận/từ chối/đổi/hủy')}
      {sw('notifyPayment', 'Báo kết quả thanh toán')}
      {sw('notifyReminder', 'Nhắc lịch trước giờ chơi')}
    </Row>
  );
}

function GuideFields() {
  return (
    <>
      <Form.Item name="bookingGuide" label="Hướng dẫn đặt sân"><Input.TextArea rows={4} /></Form.Item>
      <Form.Item name="paymentGuide" label="Hướng dẫn thanh toán"><Input.TextArea rows={3} /></Form.Item>
      <Form.Item name="cancellationPolicy" label="Chính sách hủy/đổi lịch"><Input.TextArea rows={3} /></Form.Item>
      <Form.Item name="rules" label="Nội quy chung"><Input.TextArea rows={3} /></Form.Item>
    </>
  );
}

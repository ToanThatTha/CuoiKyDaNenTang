import { useState } from 'react';
import { Alert, App, Button, Card, Checkbox, Col, Form, Input, Modal, Radio, Row, Select, Space, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import api, { errMsg } from '../api/client';
import { useFetch, useVenues } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { UserStatusTag } from '../components/Tags';
import { dt } from '../utils/format';

const ROLE_TAG = {
  ADMIN: <Tag color="red">Quản trị hệ thống</Tag>,
  MANAGER: <Tag color="gold">Quản lý cơ sở</Tag>,
  STAFF: <Tag color="blue">Nhân viên</Tag>,
};

/**
 * QL07 — Tài khoản nội bộ
 * - Quản trị hệ thống: tạo quản lý cho từng cơ sở (mỗi cơ sở 1 quản lý) và nhân viên ở bất kỳ cơ sở nào
 * - Quản lý cơ sở: chỉ tạo/sửa/khóa nhân viên thuộc cơ sở của mình
 */
export default function Staff() {
  const { message, modal } = App.useApp();
  const { user, isAdmin } = useAuth();
  const { venues } = useVenues();
  const { data, loading, reload } = useFetch('/admin/staff');
  const { data: perm } = useFetch('/admin/permissions');
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();
  const mode = Form.useWatch('permMode', form);
  const role = Form.useWatch('role', form);

  // Quản lý chỉ thao tác được trên nhân viên của cơ sở mình (không sửa chính mình/quản lý khác)
  const canEdit = (s) => s.id !== user.id && (isAdmin || s.role === 'STAFF');

  const open = (s) => {
    setEditing(s || {});
    form.resetFields();
    form.setFieldsValue(
      s
        ? { ...s, permMode: Array.isArray(s.permissions) ? 'custom' : 'role', permissions: s.permissions || perm?.rolePermissions?.STAFF }
        : { role: 'STAFF', venueId: isAdmin ? undefined : user.venueId, permMode: 'role', permissions: perm?.rolePermissions?.STAFF }
    );
  };
  const save = async ({ permMode, ...v }) => {
    const body = { ...v, permissions: (v.role ?? 'STAFF') === 'STAFF' && permMode === 'custom' ? v.permissions : null };
    if (!body.password) delete body.password;
    if (!isAdmin) {
      delete body.role;
      delete body.venueId;
    }
    try {
      if (editing.id) {
        delete body.email;
        await api.put(`/admin/staff/${editing.id}`, body);
      } else await api.post('/admin/staff', body);
      message.success('Đã lưu');
      setEditing(null);
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  const toggleLock = (s) => {
    let reason = '';
    const lock = s.status === 'ACTIVE';
    modal.confirm({
      title: lock ? `Khóa tài khoản ${s.fullName}?` : `Mở khóa ${s.fullName}?`,
      content: lock && <Input placeholder="Lý do" onChange={(e) => (reason = e.target.value)} />,
      onOk: async () => {
        try {
          await api.patch(`/admin/staff/${s.id}/status`, { status: lock ? 'LOCKED' : 'ACTIVE', reason });
          reload();
        } catch (e) {
          message.error(errMsg(e));
        }
      },
    });
  };

  const formRole = isAdmin ? role : 'STAFF';

  return (
    <>
      <div className="page-header">
        <h2>{isAdmin ? 'Tài khoản quản lý & nhân viên' : `Nhân viên — ${user.venue?.name ?? ''}`}</h2>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => open()}>{isAdmin ? 'Thêm tài khoản' : 'Thêm nhân viên'}</Button>
      </div>
      {!isAdmin && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Bạn chỉ quản lý được nhân viên thuộc cơ sở của mình. Tài khoản quản lý do quản trị hệ thống cấp." />
      )}
      <Card>
        <Table rowKey="id" loading={loading} dataSource={data} scroll={{ x: 1000 }} columns={[
          { title: 'Họ tên', dataIndex: 'fullName', render: (v, s) => <>{v} {s.id === user.id && <Tag>Bạn</Tag>}</> },
          { title: 'Email', dataIndex: 'email' },
          { title: 'SĐT', dataIndex: 'phone' },
          { title: 'Vai trò', dataIndex: 'role', render: (r) => ROLE_TAG[r] },
          ...(isAdmin ? [{ title: 'Cơ sở', render: (s) => s.venue?.name ?? (s.role === 'ADMIN' ? 'Toàn hệ thống' : <Tag color="red">Chưa gán</Tag>) }] : []),
          { title: 'Quyền', render: (s) => (s.role !== 'STAFF' ? 'Toàn quyền' : Array.isArray(s.permissions) ? <Tag color="purple">Theo nhiệm vụ ({s.permissions.length})</Tag> : 'Mặc định vai trò') },
          { title: 'Trạng thái', dataIndex: 'status', render: (v) => <UserStatusTag value={v} /> },
          { title: 'Đăng nhập gần nhất', dataIndex: 'lastLoginAt', render: dt },
          {
            title: '',
            render: (s) =>
              canEdit(s) && (
                <Space>
                  <Button size="small" onClick={() => open(s)}>Sửa</Button>
                  <Button size="small" danger={s.status === 'ACTIVE'} onClick={() => toggleLock(s)}>{s.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}</Button>
                </Space>
              ),
          },
        ]} />
      </Card>
      <Modal title={editing?.id ? 'Sửa tài khoản' : isAdmin ? 'Thêm tài khoản' : 'Thêm nhân viên'} open={!!editing} onCancel={() => setEditing(null)} onOk={() => form.submit()} width={680}>
        <Form form={form} layout="vertical" onFinish={save}>
          <Row gutter={12}>
            <Col span={12}><Form.Item name="fullName" label="Họ tên" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="email" label="Email đăng nhập" rules={[{ required: !editing?.id, type: 'email' }]}><Input disabled={!!editing?.id} /></Form.Item></Col>
            <Col span={12}><Form.Item name="phone" label="SĐT"><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="password" label={editing?.id ? 'Mật khẩu mới (để trống nếu giữ)' : 'Mật khẩu'} rules={[{ required: !editing?.id, min: 6 }]}><Input.Password /></Form.Item></Col>
            {isAdmin && (
              <>
                <Col span={12}>
                  <Form.Item name="role" label="Vai trò">
                    <Select options={[{ value: 'STAFF', label: 'Nhân viên' }, { value: 'MANAGER', label: 'Quản lý cơ sở' }, { value: 'ADMIN', label: 'Quản trị hệ thống' }]} />
                  </Form.Item>
                </Col>
                {role !== 'ADMIN' && (
                  <Col span={12}>
                    <Form.Item name="venueId" label="Thuộc cơ sở" rules={[{ required: true, message: 'Chọn cơ sở' }]} extra={role === 'MANAGER' ? 'Mỗi cơ sở chỉ có 1 quản lý' : undefined}>
                      <Select options={venues.map((v) => ({ value: v.id, label: v.name }))} />
                    </Form.Item>
                  </Col>
                )}
              </>
            )}
            {formRole === 'STAFF' && <Col span={12}><Form.Item name="permMode" label="Phân quyền"><Radio.Group options={[{ value: 'role', label: 'Theo vai trò' }, { value: 'custom', label: 'Theo nhiệm vụ' }]} /></Form.Item></Col>}
            {formRole === 'STAFF' && mode === 'custom' && perm && (
              <Col span={24}>
                <Form.Item name="permissions" label="Quyền được cấp">
                  <Checkbox.Group style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 6 }} options={Object.entries(perm.permissions).map(([k, l]) => ({ value: k, label: l }))} />
                </Form.Item>
              </Col>
            )}
          </Row>
        </Form>
      </Modal>
    </>
  );
}

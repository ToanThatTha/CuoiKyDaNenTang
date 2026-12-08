import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button, Card, Form, Input, Typography, Alert } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '../auth/AuthContext';
import { errMsg } from '../api/client';

export default function Login() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  if (user) return <Navigate to="/" replace />;

  const onFinish = async ({ identifier, password }) => {
    setLoading(true);
    setError('');
    try {
      await login(identifier, password);
      nav('/');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-bg">
      <Card style={{ width: '100%', maxWidth: 400 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 44 }}>🏸</div>
          <Typography.Title level={3} style={{ margin: 0 }}>ShuttleUp Admin</Typography.Title>
          <Typography.Text type="secondary">Dành cho nhân viên & chủ quán</Typography.Text>
        </div>
        {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
        <Form layout="vertical" onFinish={onFinish} initialValues={{ identifier: 'admin@shuttleup.vn' }}>
          <Form.Item name="identifier" label="Email hoặc số điện thoại" rules={[{ required: true, message: 'Nhập email hoặc SĐT' }]}>
            <Input prefix={<UserOutlined />} size="large" />
          </Form.Item>
          <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
            <Input.Password prefix={<LockOutlined />} size="large" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={loading}>Đăng nhập</Button>
        </Form>
        <Typography.Paragraph type="secondary" style={{ marginTop: 16, fontSize: 12 }}>
          Mẫu: quản trị admin@shuttleup.vn / Admin@123 — quản lý quanly.nhs@shuttleup.vn / Quanly@123 — nhân viên staff@shuttleup.vn / Staff@123
        </Typography.Paragraph>
      </Card>
    </div>
  );
}

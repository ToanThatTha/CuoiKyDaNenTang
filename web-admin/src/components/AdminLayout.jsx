import { useMemo, useState } from 'react';
import { Layout, Menu, Avatar, Dropdown, Typography, Grid, Drawer, Button, Tag } from 'antd';
import {
  DashboardOutlined, CalendarOutlined, UnorderedListOutlined, DollarOutlined, TeamOutlined, CustomerServiceOutlined,
  AppstoreOutlined, LockOutlined, TagsOutlined, GiftOutlined, BarChartOutlined, IdcardOutlined, SettingOutlined,
  StarOutlined, LogoutOutlined, MenuOutlined, HistoryOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const { Sider, Header, Content } = Layout;

export const NAV = [
  { key: '/', icon: <DashboardOutlined />, label: 'Tổng quan', perm: ['reports.view'] },
  { key: '/schedule', icon: <CalendarOutlined />, label: 'Lịch sân', perm: ['schedule.view'] },
  { key: '/bookings', icon: <UnorderedListOutlined />, label: 'Đơn đặt sân', perm: ['bookings.view'] },
  { key: '/payments', icon: <DollarOutlined />, label: 'Thanh toán', perm: ['payments.view'] },
  { key: '/customers', icon: <TeamOutlined />, label: 'Khách hàng', perm: ['customers.view'] },
  { key: '/support', icon: <CustomerServiceOutlined />, label: 'Yêu cầu hỗ trợ', perm: ['support.handle', 'support.approve'] },
  { type: 'divider' },
  { key: '/venues', icon: <AppstoreOutlined />, label: 'Cơ sở & sân', perm: ['courts.manage'] },
  { key: '/blocks', icon: <LockOutlined />, label: 'Khóa sân', perm: ['courts.manage'] },
  { key: '/pricing', icon: <TagsOutlined />, label: 'Bảng giá', perm: ['pricing.manage'] },
  { key: '/promotions', icon: <GiftOutlined />, label: 'Khuyến mãi', perm: ['promotions.manage'] },
  { key: '/reports', icon: <BarChartOutlined />, label: 'Báo cáo', perm: ['reports.view'] },
  { key: '/reviews', icon: <StarOutlined />, label: 'Đánh giá', perm: ['reviews.manage'] },
  { key: '/staff', icon: <IdcardOutlined />, label: 'Nhân viên', perm: ['staff.manage'] },
  //{ key: '/audit-logs', icon: <HistoryOutlined />, label: 'Nhật ký thao tác', perm: ['staff.manage'] },
  { key: '/settings', icon: <SettingOutlined />, label: 'Cấu hình', perm: ['settings.manage'] },
];

export default function AdminLayout() {
  const { user, logout, can } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const screens = Grid.useBreakpoint();
  const [open, setOpen] = useState(false);
  const items = useMemo(() => {
    const list = NAV.filter((n) => n.type === 'divider' || can(...n.perm)).map(({ perm, ...rest }) => rest);
    return list.filter((n, i) => !(n.type === 'divider' && (i === 0 || i === list.length - 1)));
  }, [can]);
  const selected = '/' + (loc.pathname.split('/')[1] || '');

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      style={{ background: 'transparent', borderInlineEnd: 0 }}
      selectedKeys={[selected]}
      items={items}
      onClick={({ key }) => {
        nav(key);
        setOpen(false);
      }}
    />
  );
  const logo = (
    <div style={{ color: '#fff', fontWeight: 700, fontSize: 18, padding: '18px 20px' }}>
      🏸 ShuttleUp <span style={{ fontWeight: 400, opacity: 0.7, fontSize: 13 }}>Admin</span>
    </div>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {screens.lg ? (
        <Sider width={230} style={{ background: '#0f2e1d', position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
          {logo}
          <div style={{ background: '#0f2e1d' }}>{menu}</div>
        </Sider>
      ) : (
        <Drawer placement="left" open={open} onClose={() => setOpen(false)} width={240} styles={{ body: { padding: 0, background: '#0f2e1d' } }} closable={false}>
          {logo}
          {menu}
        </Drawer>
      )}
      <Layout>
        <Header style={{ background: '#fff', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e5e7eb' }}>
          <div>{!screens.lg && <Button icon={<MenuOutlined />} onClick={() => setOpen(true)} />}</div>
          <Dropdown menu={{ items: [{ key: 'logout', icon: <LogoutOutlined />, label: 'Đăng xuất', onClick: async () => { await logout(); nav('/login'); } }] }}>
            <div style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Avatar style={{ background: '#15803d' }}>{user?.fullName?.[0]}</Avatar>
              <div style={{ lineHeight: 1.2 }}>
                <Typography.Text strong>{user?.fullName}</Typography.Text>
                <div>
                  <Tag color={{ ADMIN: 'red', MANAGER: 'gold', STAFF: 'blue' }[user?.role]} style={{ marginTop: 2 }}>
                    {{ ADMIN: 'Quản trị hệ thống', MANAGER: 'Quản lý', STAFF: 'Nhân viên' }[user?.role]}
                    {user?.venue ? ` · ${user.venue.name}` : ''}
                  </Tag>
                </div>
              </div>
            </div>
          </Dropdown>
        </Header>
        <Content style={{ padding: screens.md ? 24 : 12 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}

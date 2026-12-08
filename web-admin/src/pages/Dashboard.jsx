import { useState } from 'react';
import { Card, Col, DatePicker, Row, Select, Spin, Statistic, Table, Progress } from 'antd';
import { CalendarOutlined, DollarOutlined, ClockCircleOutlined, AppstoreOutlined, ToolOutlined } from '@ant-design/icons';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import dayjs from 'dayjs';
import { useFetch, useVenues } from '../api/hooks';
import { BOOKING_STATUS, money } from '../utils/format';

const STATUS_COLORS = { PENDING: '#d97706', CONFIRMED: '#2563eb', CHECKED_IN: '#0891b2', IN_USE: '#7c3aed', COMPLETED: '#16a34a', CANCELLED: '#9ca3af', REJECTED: '#dc2626' };
const short = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}tr` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v);

/** QL01 — Dashboard tổng quan */
export default function Dashboard() {
  const { venues } = useVenues();
  const [range, setRange] = useState([dayjs().subtract(6, 'day'), dayjs()]);
  const [venueId, setVenueId] = useState();
  const { data, loading } = useFetch('/admin/dashboard', { from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD'), venueId });

  const statusData = data ? Object.entries(data.statusCounts).map(([k, v]) => ({ name: BOOKING_STATUS[k].label, value: v, key: k })) : [];

  return (
    <>
      <div className="page-header">
        <h2>Tổng quan</h2>
        <div className="toolbar" style={{ margin: 0 }}>
          {venues.length > 1 && <Select allowClear placeholder="Tất cả cơ sở" style={{ width: 200 }} value={venueId} onChange={setVenueId} options={venues.map((v) => ({ value: v.id, label: v.name }))} />}
          <DatePicker.RangePicker value={range} onChange={(r) => r && setRange(r)} format="DD/MM/YYYY" allowClear={false} />
        </div>
      </div>
      <Spin spinning={loading}>
        {data && (
          <>
            <Row gutter={[16, 16]}>
              <Col xs={12} md={8} xl={4}><Card><Statistic title="Đơn hôm nay" value={data.todayBookings} prefix={<CalendarOutlined />} /></Card></Col>
              <Col xs={12} md={8} xl={5}><Card><Statistic title="Doanh thu hôm nay" value={data.todayRevenue} formatter={money} prefix={<DollarOutlined />} /></Card></Col>
              <Col xs={12} md={8} xl={5}><Card><Statistic title="Đơn chờ xác nhận" value={data.pendingNow} valueStyle={{ color: data.pendingNow ? '#d97706' : undefined }} prefix={<ClockCircleOutlined />} /></Card></Col>
              <Col xs={12} md={8} xl={5}><Card><Statistic title="Sân hoạt động / bảo trì" value={data.courts.active} suffix={<span style={{ fontSize: 16, color: '#d97706' }}> / {data.courts.maintenance} <ToolOutlined /></span>} prefix={<AppstoreOutlined />} /></Card></Col>
              <Col xs={24} md={16} xl={5}><Card><div style={{ color: '#6b7280', marginBottom: 6 }}>Tỷ lệ lấp đầy (kỳ chọn)</div><Progress percent={data.occupancyRate} strokeColor="#15803d" /></Card></Col>
            </Row>
            <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
              <Col xs={24} xl={16}>
                <Card title={`Doanh thu ${range[0].format('DD/MM')} – ${range[1].format('DD/MM')} · Tổng ${money(data.totals.revenue)}`}>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={data.revenueSeries.map((r) => ({ ...r, label: dayjs(r.period).format('DD/MM') }))}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" />
                      <YAxis tickFormatter={short} />
                      <Tooltip formatter={(v) => money(v)} />
                      <Legend />
                      <Bar dataKey="cash" name="Tiền mặt" stackId="a" fill="#16a34a" />
                      <Bar dataKey="online" name="VNPAY" stackId="a" fill="#2563eb" />
                      <Bar dataKey="transfer" name="Chuyển khoản" stackId="a" fill="#a855f7" />
                    </BarChart>
                  </ResponsiveContainer>
                </Card>
              </Col>
              <Col xs={24} xl={8}>
                <Card title="Đơn theo trạng thái (kỳ chọn)">
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                        {statusData.map((s) => <Cell key={s.key} fill={STATUS_COLORS[s.key]} />)}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </Card>
              </Col>
              <Col xs={24} xl={12}>
                <Card title="Số giờ đặt theo ngày">
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={data.revenueSeries.map((r) => ({ ...r, label: dayjs(r.period).format('DD/MM') }))}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="bookedHours" name="Giờ đã đặt" stroke="#15803d" strokeWidth={2} />
                      <Line type="monotone" dataKey="bookings" name="Số đơn" stroke="#2563eb" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </Card>
              </Col>
              <Col xs={24} xl={12}>
                <Card title="Tỷ lệ lấp đầy theo sân">
                  <Table size="small" rowKey="courtId" pagination={false} dataSource={data.occupancyByCourt} columns={[
                    { title: 'Sân', render: (r) => `${r.courtName} — ${r.venueName}` },
                    { title: 'Giờ đặt', dataIndex: 'bookedHours' },
                    { title: 'Lấp đầy', dataIndex: 'occupancyRate', render: (v) => <Progress percent={v} size="small" strokeColor="#15803d" /> },
                  ]} />
                </Card>
              </Col>
            </Row>
          </>
        )}
      </Spin>
    </>
  );
}

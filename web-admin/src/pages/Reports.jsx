import { useState } from 'react';
import { App, Button, Card, Col, DatePicker, Radio, Row, Select, Space, Statistic, Table } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import dayjs from 'dayjs';
import api, { errMsg } from '../api/client';
import { useFetch, useVenues } from '../api/hooks';
import { money } from '../utils/format';

const short = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}tr` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v);

/** QL06 — Báo cáo doanh thu, so sánh sân, tỷ lệ lấp đầy, xuất Excel/CSV */
export default function Reports() {
  const { message } = App.useApp();
  const { venues } = useVenues();
  const [groupBy, setGroupBy] = useState('day');
  const [range, setRange] = useState([dayjs().subtract(29, 'day'), dayjs()]);
  const [venueId, setVenueId] = useState();
  const params = { from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD'), venueId, groupBy };
  const { data: rev, loading } = useFetch('/admin/reports/revenue', params);
  const { data: courts, loading: l2 } = useFetch('/admin/reports/courts', params);

  const exportFile = async (format) => {
    try {
      const res = await api.get('/admin/reports/export', { params: { ...params, format }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bao-cao_${params.from}_${params.to}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const presets = (g) => {
    setGroupBy(g);
    if (g === 'month') setRange([dayjs().subtract(11, 'month').startOf('month'), dayjs()]);
    if (g === 'year') setRange([dayjs().subtract(4, 'year').startOf('year'), dayjs()]);
    if (g === 'day') setRange([dayjs().subtract(29, 'day'), dayjs()]);
  };

  return (
    <>
      <div className="page-header">
        <h2>Báo cáo doanh thu</h2>
        <Space>
          <Button icon={<DownloadOutlined />} onClick={() => exportFile('xlsx')}>Xuất Excel</Button>
          <Button icon={<DownloadOutlined />} onClick={() => exportFile('csv')}>Xuất CSV</Button>
        </Space>
      </div>
      <div className="toolbar">
        <Radio.Group value={groupBy} onChange={(e) => presets(e.target.value)} optionType="button" options={[{ value: 'day', label: 'Theo ngày' }, { value: 'month', label: 'Theo tháng' }, { value: 'year', label: 'Theo năm' }]} />
        <DatePicker.RangePicker value={range} onChange={(r) => r && setRange(r)} format="DD/MM/YYYY" allowClear={false} />
        {venues.length > 1 && <Select allowClear placeholder="Tất cả cơ sở" style={{ width: 200 }} value={venueId} onChange={setVenueId} options={venues.map((v) => ({ value: v.id, label: v.name }))} />}
      </div>
      {rev && (
        <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
          <Col xs={12} md={6}><Card><Statistic title="Doanh thu thực thu" value={rev.totals.revenue} formatter={money} /></Card></Col>
          <Col xs={12} md={6}><Card><Statistic title="Số đơn" value={rev.totals.bookings} /></Card></Col>
          <Col xs={12} md={6}><Card><Statistic title="Giờ đã đặt" value={rev.totals.bookedHours} precision={1} /></Card></Col>
          <Col xs={12} md={6}><Card><Statistic title="Hủy / từ chối" value={rev.totals.cancelled} /></Card></Col>
        </Row>
      )}
      <Card title="Doanh thu theo kỳ" loading={loading} style={{ marginBottom: 16 }}>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={rev?.rows || []}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="period" />
            <YAxis tickFormatter={short} />
            <Tooltip formatter={(v) => money(v)} />
            <Legend />
            <Bar dataKey="cash" name="Tiền mặt" stackId="a" fill="#16a34a" />
            <Bar dataKey="online" name="VNPAY" stackId="a" fill="#2563eb" />
            <Bar dataKey="transfer" name="Chuyển khoản" stackId="a" fill="#a855f7" />
          </BarChart>
        </ResponsiveContainer>
        <Table size="small" rowKey="period" dataSource={rev?.rows || []} pagination={{ pageSize: 10 }} scroll={{ x: 700 }} columns={[
          { title: 'Kỳ', dataIndex: 'period' }, { title: 'Doanh thu', dataIndex: 'revenue', render: money, align: 'right' },
          { title: 'Tiền mặt', dataIndex: 'cash', render: money, align: 'right' }, { title: 'VNPAY', dataIndex: 'online', render: money, align: 'right' },
          { title: 'Số đơn', dataIndex: 'bookings' }, { title: 'Hoàn thành', dataIndex: 'completed' }, { title: 'Giờ đặt', dataIndex: 'bookedHours', render: (v) => v.toFixed(1) },
        ]} />
      </Card>
      <Card title="So sánh giữa các sân" loading={l2}>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={(courts || []).map((c) => ({ ...c, label: `${c.courtName} (${c.venueName.replace('ShuttleUp ', '')})` }))}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" interval={0} tick={{ fontSize: 11 }} />
            <YAxis yAxisId="l" tickFormatter={short} />
            <YAxis yAxisId="r" orientation="right" unit="%" domain={[0, 100]} />
            <Tooltip formatter={(v, n) => (n === 'Doanh thu' ? money(v) : `${v}%`)} />
            <Legend />
            <Bar yAxisId="l" dataKey="revenue" name="Doanh thu" fill="#15803d" />
            <Bar yAxisId="r" dataKey="occupancyRate" name="Tỷ lệ lấp đầy" fill="#f59e0b" />
          </BarChart>
        </ResponsiveContainer>
        <Table size="small" rowKey="courtId" dataSource={courts || []} pagination={false} scroll={{ x: 700 }} columns={[
          { title: 'Cơ sở', dataIndex: 'venueName' }, { title: 'Sân', dataIndex: 'courtName' }, { title: 'Doanh thu', dataIndex: 'revenue', render: money, align: 'right' },
          { title: 'Số đơn', dataIndex: 'bookings' }, { title: 'Giờ đặt', dataIndex: 'bookedHours' }, { title: 'Giờ khả dụng', dataIndex: 'capacityHours' }, { title: 'Lấp đầy', dataIndex: 'occupancyRate', render: (v) => `${v}%` },
        ]} />
      </Card>
    </>
  );
}

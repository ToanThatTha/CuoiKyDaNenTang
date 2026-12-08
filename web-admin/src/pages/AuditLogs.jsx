import { useState } from 'react';
import { Card, DatePicker, Input, Table, Tag, Typography } from 'antd';
import { useFetch } from '../api/hooks';
import { dt } from '../utils/format';

/** QL07 — Lịch sử thao tác quan trọng */
export default function AuditLogs() {
  const [filters, setFilters] = useState({ page: 1, pageSize: 30 });
  const { data, loading } = useFetch('/admin/audit-logs', filters);
  const set = (p) => setFilters((f) => ({ ...f, page: 1, ...p }));
  return (
    <>
      <div className="page-header"><h2>Nhật ký thao tác</h2></div>
      <Card>
        <div className="toolbar">
          <Input.Search allowClear placeholder="Hành động (VD: BOOKING, PAYMENT, STAFF)" style={{ width: 300 }} onSearch={(v) => set({ action: v || undefined })} />
          <DatePicker.RangePicker format="DD/MM/YYYY" onChange={(r) => set({ from: r?.[0]?.format('YYYY-MM-DD'), to: r?.[1]?.format('YYYY-MM-DD') })} />
        </div>
        <Table rowKey="id" loading={loading} dataSource={data?.items} scroll={{ x: 900 }}
          pagination={{ current: filters.page, pageSize: filters.pageSize, total: data?.total, onChange: (page) => setFilters((f) => ({ ...f, page })) }}
          columns={[
            { title: 'Thời gian', dataIndex: 'createdAt', render: dt, width: 150 },
            { title: 'Người thực hiện', render: (l) => l.actor ? <>{l.actor.fullName} <Tag>{l.actor.role}</Tag></> : 'Hệ thống' },
            { title: 'Hành động', dataIndex: 'action', render: (v) => <Tag color="blue">{v}</Tag> },
            { title: 'Đối tượng', render: (l) => `${l.entity} #${l.entityId ?? ''}` },
            { title: 'Chi tiết', dataIndex: 'detail', render: (v) => v && <Typography.Text style={{ fontSize: 12 }} ellipsis={{ tooltip: JSON.stringify(v) }}>{JSON.stringify(v)}</Typography.Text>, width: 360 },
            { title: 'IP', dataIndex: 'ip' },
          ]} />
      </Card>
    </>
  );
}

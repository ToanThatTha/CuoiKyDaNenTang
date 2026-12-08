import { App, Card, Rate, Switch, Table } from 'antd';
import api, { errMsg } from '../api/client';
import { useFetch } from '../api/hooks';
import { dt } from '../utils/format';

/** Quản lý đánh giá của khách (ẩn nội dung không phù hợp) */
export default function Reviews() {
  const { message } = App.useApp();
  const { data, loading, reload } = useFetch('/admin/reviews');
  const toggle = async (r, visible) => {
    try {
      await api.patch(`/admin/reviews/${r.id}`, { hidden: !visible });
      reload();
    } catch (e) {
      message.error(errMsg(e));
    }
  };
  return (
    <>
      <div className="page-header"><h2>Đánh giá</h2></div>
      <Card>
        <Table rowKey="id" loading={loading} dataSource={data} scroll={{ x: 900 }} columns={[
          { title: 'Ngày', dataIndex: 'createdAt', render: dt },
          { title: 'Khách', render: (r) => r.user.fullName },
          { title: 'Sân', render: (r) => `${r.court.name} — ${r.venue.name}` },
          { title: 'Đơn', render: (r) => r.booking.code },
          { title: 'Điểm', dataIndex: 'rating', render: (v) => <Rate disabled value={v} style={{ fontSize: 14 }} /> },
          { title: 'Nhận xét', dataIndex: 'comment', width: 320 },
          { title: 'Hiển thị', render: (r) => <Switch checked={!r.hidden} onChange={(v) => toggle(r, v)} /> },
        ]} />
      </Card>
    </>
  );
}

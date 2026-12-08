import { Tag } from 'antd';
import { BOOKING_STATUS, PAYMENT_STATUS, TXN_STATUS, COURT_STATUS, USER_STATUS, SUPPORT_STATUS } from '../utils/format';

const make = (map) => ({ value }) => {
  const s = map[value];
  return s ? <Tag color={s.color}>{s.label}</Tag> : <Tag>{value}</Tag>;
};

export const BookingStatusTag = make(BOOKING_STATUS);
export const PaymentStatusTag = make(PAYMENT_STATUS);
export const TxnStatusTag = make(TXN_STATUS);
export const CourtStatusTag = make(COURT_STATUS);
export const UserStatusTag = make(USER_STATUS);
export const SupportStatusTag = make(SUPPORT_STATUS);

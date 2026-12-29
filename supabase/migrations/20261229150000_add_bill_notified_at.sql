alter table public.bills
  add column if not exists notified_at timestamptz;

comment on column public.bills.notified_at is
  'Timestamp when an order-ready notification handoff was initiated from Saved Bills. It does not confirm message delivery.';

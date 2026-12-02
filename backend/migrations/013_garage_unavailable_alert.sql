alter table dispatch_alerts drop constraint dispatch_alerts_kind_check;
alter table dispatch_alerts add constraint dispatch_alerts_kind_check
  check (kind in ('unassigned', 'declined', 'accept_timeout', 'sos', 'no_technician', 'garage_unavailable'));

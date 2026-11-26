-- Phone number each person enters themselves; shown to the other side of a rescue job only while it is running. Never logged or audited.
alter table users add column phone text not null default '';

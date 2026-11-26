-- Rescue activities used to show the raw problem code ("battery"); rename them to what the customer chose ("Ắc quy").
update activities a set detail = m.title || substr(a.detail, length(m.code) + 1)
from (values ('wontStart', 'Xe không khởi động'), ('battery', 'Ắc quy'), ('flatTire', 'Lốp xịt'), ('outOfFuel', 'Hết nhiên liệu'),
             ('evDepleted', 'Hết pin EV'), ('accident', 'Tai nạn'), ('towing', 'Kéo xe'), ('locked', 'Khóa xe'), ('other', 'Khác')) as m(code, title)
where a.kind = 'rescue' and (a.detail = m.code or a.detail like m.code || ' · %');

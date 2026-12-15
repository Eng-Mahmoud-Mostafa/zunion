-- المخزن (Stock). Idempotent and additive. Run the first statement on its own first (new enum value).
alter type user_role add value if not exists 'Storekeeper';

insert into roles (name, description, status, permissions, is_system_role)
values ('Storekeeper', 'مسؤول مخزن - تغيير الكميات وطلبات المخزن فقط', 'active', '["stock.view","stock.adjust","stock.fulfill"]'::jsonb, true)
on conflict (name) do nothing;
-- Business tables (products.quantity/unit, stock_movements, stock_requests) are created by the app at boot (backend/src/stock.ts).

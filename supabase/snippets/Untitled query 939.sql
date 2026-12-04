select public_code, label
from public.dining_tables
where is_active = true
limit 1;

select id, name
from public.products
where is_active = true and is_available = true
limit 15;

select order_number, payment_status, kitchen_status, paid_at
from public.orders
where order_number = 'MK-181126-001';

   ```sql
   INSERT INTO public.staff_profiles (user_id, role, is_active)
   SELECT id, 'admin', true
   FROM auth.users
   WHERE email = 'admin@contoh.test'
   ON CONFLICT (user_id)
   DO UPDATE SET role = 'admin', is_active = true;
   ```

INSERT INTO public.staff_profiles (user_id, role)
SELECT id, 'admin'::public.staff_role
FROM auth.users
WHERE email = 'admin-test@example.com';

INSERT INTO public.staff_profiles (user_id, role)
SELECT id, 'staf'::public.staff_role
FROM auth.users
WHERE email = 'staf-test@example.com';

SELECT u.email, p.role, p.is_active
FROM auth.users AS u
JOIN public.staff_profiles AS p ON p.user_id = u.id
WHERE u.email IN ('admin-test@example.com', 'staf-test@example.com')
ORDER BY u.email;
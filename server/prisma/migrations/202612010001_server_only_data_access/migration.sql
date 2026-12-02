-- Restaurant data is served by the authenticated Express API. Supabase's
-- browser-facing roles must not bypass those permissions through the Data API.
DO $$
DECLARE
  table_name text;
  api_role text;
BEGIN
  FOR table_name IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename = ANY(ARRAY[
      'Role', 'Permission', 'RolePermission', 'User', 'Session',
      'RestaurantSettings', 'Kiosk', 'Category', 'KitchenStation', 'Product',
      'ProductImage', 'ModifierGroup', 'ModifierOption', 'ProductModifierGroup',
      'Supplier', 'Ingredient', 'ProductRecipe', 'ModifierRecipe',
      'InventoryTransaction', 'InventoryReservation', 'QueueCounter', 'Order',
      'OrderItem', 'OrderItemModifier', 'OrderStatusHistory', 'Payment', 'Refund',
      'Receipt', 'Promotion', 'PromotionRedemption', 'CashierShift', 'AuditLog',
      '_prisma_migrations'
    ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', table_name);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
    LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, api_role);
    END LOOP;
  END LOOP;

  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
  END LOOP;
END $$;

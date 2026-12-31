using HMS.Models;
using Microsoft.EntityFrameworkCore;

namespace HMS.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options)
    {
    }

    public DbSet<User> Users { get; set; }

    public DbSet<Role> Roles { get; set; }

    public DbSet<PasswordResetToken> PasswordResetTokens { get; set; }

    public DbSet<MenuItem> MenuItems { get; set; }

    public DbSet<StaffPerson> StaffPersons { get; set; }

    public DbSet<RestaurantTable> RestaurantTables { get; set; }

    public DbSet<Branch> Branches { get; set; }

    public DbSet<KotOrder> KotOrders { get; set; }

    public DbSet<KotOrderItem> KotOrderItems { get; set; }

    // Merged Hotel Management DbSets
    public DbSet<DiningTable> DiningTables { get; set; }

    public DbSet<DiningSection> DiningSections { get; set; }

    public DbSet<MenuCategory> MenuCategories { get; set; }

    public DbSet<Staff> Staff { get; set; }

    public DbSet<Order> Orders { get; set; }
    public DbSet<DailyOrderSequence> DailyOrderSequences { get; set; }

    public DbSet<OrderItem> OrderItems { get; set; }

    public DbSet<KitchenStation> KitchenStations { get; set; }

    public DbSet<KitchenOrderTicket> KitchenOrderTickets { get; set; }

    public DbSet<Invoice> Invoices { get; set; }

    public DbSet<InvoicePayment> InvoicePayments { get; set; }

    public DbSet<Customer> Customers { get; set; }

    public DbSet<CustomerOtpToken> CustomerOtpTokens { get; set; }

    public DbSet<CustomerRefreshToken> CustomerRefreshTokens { get; set; }

    public DbSet<Reservation> Reservations { get; set; }

    public DbSet<ReservationPayment> ReservationPayments { get; set; }

    public DbSet<ReservationOtpToken> ReservationOtpTokens { get; set; }

    public DbSet<Ingredient> Ingredients { get; set; }

    public DbSet<SalaryPayment> SalaryPayments { get; set; }

    public DbSet<InventoryPurchase> InventoryPurchases { get; set; }

    public DbSet<InventoryPurchaseRecord> InventoryPurchaseRecords { get; set; }

    public DbSet<Supplier> Suppliers { get; set; }

    public DbSet<PurchaseOrder> PurchaseOrders { get; set; }

    public DbSet<Attendance> Attendances { get; set; }

    public DbSet<Promotion> Promotions { get; set; }

    public DbSet<DeliveryOrder> DeliveryOrders { get; set; }
    public DbSet<RestaurantSetting> RestaurantSettings { get; set; }
    public DbSet<Setting> Settings { get; set; }
    public DbSet<RestaurantThemeSetting> RestaurantThemeSettings { get; set; }

    // Accounting & Audit
    public DbSet<ChartOfAccount> ChartOfAccounts { get; set; }
    public DbSet<JournalVoucher> JournalVouchers { get; set; }
    public DbSet<JournalVoucherLine> JournalVoucherLines { get; set; }
    public DbSet<DailyCashBankRegister> DailyCashBankRegisters { get; set; }

    // PIRNAV SaaS Multi-Tenant Entities (Phase 3.31A / 3.31B)
    public DbSet<Organization> Organizations { get; set; }
    public DbSet<Restaurant> Restaurants { get; set; }
    public DbSet<UserWorkspaceAccess> UserWorkspaceAccesses { get; set; }
    public DbSet<RestaurantRegistration> RestaurantRegistrations { get; set; }
    public DbSet<DemoRequest> DemoRequests { get; set; }
    public DbSet<TenantSubscription> TenantSubscriptions { get; set; }
    public DbSet<SubscriptionPlan> SubscriptionPlans { get; set; }
    public DbSet<CustomPricingQuote> CustomPricingQuotes { get; set; }
    public DbSet<RolePermission> RolePermissions { get; set; }
    public DbSet<PlatformSetting> PlatformSettings { get; set; }
    public DbSet<SaasBillingInvoice> SaasBillingInvoices { get; set; }
    public DbSet<SupportTicket> SupportTickets { get; set; }
    public DbSet<SupportTicketNote> SupportTicketNotes { get; set; }
    public DbSet<Brand> Brands { get; set; }
    public DbSet<BrandTenant> BrandTenants { get; set; }
    public DbSet<BrandRestaurant> BrandRestaurants { get; set; }
    public DbSet<PlatformNotification> PlatformNotifications { get; set; }
    public DbSet<UserSession> UserSessions { get; set; }
    public DbSet<AuditLog> AuditLogs { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // ============================================================
        // USERS
        // ============================================================

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("users");

            entity.HasKey(u => u.UserId);

            entity.Property(u => u.UserId)
                .HasColumnName("user_id");

            entity.Property(u => u.RoleId)
                .HasColumnName("role_id")
                .IsRequired();

            entity.Property(u => u.BranchId)
                .HasColumnName("branch_id");

            entity.Property(u => u.UserName)
                .HasColumnName("user_name")
                .HasMaxLength(60)
                .IsRequired();

            entity.Property(u => u.Password)
                .HasColumnName("password")
                .HasMaxLength(255);

            // ConfirmPassword is for request validation only; never stored in the database.
            entity.Ignore(u => u.ConfirmPassword);

            entity.Property(u => u.PasswordHash)
                .HasColumnName("password_hash")
                .HasMaxLength(255)
                .IsRequired();

            entity.Property(u => u.FullName)
                .HasColumnName("full_name")
                .HasMaxLength(100);

            entity.Property(u => u.Email)
                .HasColumnName("email")
                .HasMaxLength(100)
                .IsRequired();

            entity.Property(u => u.Phone)
                .HasColumnName("phone")
                .HasMaxLength(20);

            entity.Property(u => u.PinCode)
                .HasColumnName("pin_code")
                .HasMaxLength(10);

            entity.Property(u => u.IsActive)
                .HasColumnName("is_active")
                .IsRequired();

            entity.Property(u => u.LastLogin)
                .HasColumnName("last_login");

            entity.Property(u => u.DeletedAt)
                .HasColumnName("deleted_at");

            entity.Property(u => u.CreatedAt)
                .HasColumnName("created_at");

            entity.Property(u => u.UpdatedAt)
                .HasColumnName("updated_at");

            entity.Property(u => u.CreatedBy)
                .HasColumnName("created_by");

            entity.Property(u => u.UpdatedBy)
                .HasColumnName("updated_by");

            entity.Property(u => u.FailedLoginAttempts)
                .HasColumnName("failed_login_attempts")
                .HasDefaultValue(0);

            entity.Property(u => u.LockoutUntil)
                .HasColumnName("lockout_until");

            entity.Property(u => u.LastFailedLoginAt)
                .HasColumnName("last_failed_login_at");

            entity.Property(u => u.MfaEnabled)
                .HasColumnName("mfa_enabled")
                .HasDefaultValue(false);

            entity.Property(u => u.MfaSecretEncrypted)
                .HasColumnName("mfa_secret_encrypted")
                .HasMaxLength(512);

            entity.Property(u => u.MfaRecoveryCodesJson)
                .HasColumnName("mfa_recovery_codes_json");

            entity.Property(u => u.MfaEnrolledAt)
                .HasColumnName("mfa_enrolled_at");

            entity.HasOne(u => u.Role)
                .WithMany(r => r.Users)
                .HasForeignKey(u => u.RoleId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ============================================================
        // AUDIT LOGS
        // ============================================================

        modelBuilder.Entity<AuditLog>(entity =>
        {
            entity.ToTable("audit_logs");
            entity.HasKey(a => a.LogId);
            entity.Property(a => a.LogId).HasColumnName("log_id");
            entity.Property(a => a.UserId).HasColumnName("user_id");
            entity.Property(a => a.Username).HasColumnName("username").HasMaxLength(100);
            entity.Property(a => a.Action).HasColumnName("action").HasMaxLength(100).IsRequired();
            entity.Property(a => a.TableName).HasColumnName("table_name").HasMaxLength(100).IsRequired();
            entity.Property(a => a.RecordId).HasColumnName("record_id").HasMaxLength(100);
            entity.Property(a => a.OldValue).HasColumnName("old_value");
            entity.Property(a => a.NewValue).HasColumnName("new_value");
            entity.Property(a => a.IpAddress).HasColumnName("ip_address").HasMaxLength(50);
            entity.Property(a => a.Severity).HasColumnName("severity").HasMaxLength(20).HasDefaultValue("INFO");
            entity.Property(a => a.CreatedAt).HasColumnName("created_at");
        });

        // ============================================================
        // ROLES
        // ============================================================

        modelBuilder.Entity<Role>(entity =>
        {
            entity.ToTable("roles");

            entity.HasKey(r => r.RoleId);

            entity.Property(r => r.RoleId)
                .HasColumnName("role_id");

            entity.Property(r => r.RoleName)
                .HasColumnName("role_name")
                .HasMaxLength(50)
                .IsRequired();

            entity.Property(r => r.Description)
                .HasColumnName("description")
                .HasMaxLength(255);

            entity.Property(r => r.IsActive)
                .HasColumnName("is_active")
                .IsRequired();

            entity.Property(r => r.DeletedAt)
                .HasColumnName("deleted_at");

            entity.Property(r => r.CreatedAt)
                .HasColumnName("created_at");

            entity.Property(r => r.UpdatedAt)
                .HasColumnName("updated_at");

            entity.Property(r => r.CreatedBy)
                .HasColumnName("created_by");

            entity.Property(r => r.UpdatedBy)
                .HasColumnName("updated_by");
        });

        // ============================================================
        // PASSWORD RESET TOKENS
        // ============================================================

        modelBuilder.Entity<PasswordResetToken>(entity =>
        {
            entity.ToTable("password_reset_tokens");

            entity.HasKey(x => x.ResetId);

            entity.Property(x => x.ResetId)
                .HasColumnName("reset_id");

            entity.Property(x => x.UserId)
                .HasColumnName("user_id")
                .IsRequired();

            entity.Property(x => x.OtpHash)
                .HasColumnName("otp_hash")
                .HasMaxLength(255)
                .IsRequired();

            entity.Property(x => x.ExpiresAt)
                .HasColumnName("expires_at")
                .IsRequired();

            entity.Property(x => x.VerifiedAt)
                .HasColumnName("verified_at");

            entity.Property(x => x.UsedAt)
                .HasColumnName("used_at");

            entity.Property(x => x.Attempts)
                .HasColumnName("attempts")
                .IsRequired();

            entity.Property(x => x.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ============================================================
        // MENU ITEMS
        // ============================================================

        modelBuilder.Entity<MenuItem>(entity =>
        {
            entity.ToTable("menu_items");
            entity.HasKey(m => m.MenuItemId);
            entity.Property(m => m.BranchId).HasColumnName("branch_id");
        });

        // ============================================================
        // STAFF PERSONS
        // ============================================================

        modelBuilder.Entity<StaffPerson>(entity =>
        {
            entity.ToTable("staff_persons");
            entity.HasKey(s => s.StaffId);
        });

        // ============================================================
        // RESTAURANT TABLES
        // ============================================================

        modelBuilder.Entity<RestaurantTable>(entity =>
        {
            entity.ToTable("restaurant_tables");
            entity.HasKey(t => t.TableId);

            entity.HasOne(t => t.AssignedServer)
                .WithMany(s => s.AssignedTables)
                .HasForeignKey(t => t.AssignedServerId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // ============================================================
        // KITCHEN ORDER TICKETS (KOT)
        // ============================================================

        modelBuilder.Entity<KotOrder>(entity =>
        {
            entity.ToTable("kot_orders");
            entity.HasKey(o => o.OrderId);
        });

        modelBuilder.Entity<KotOrderItem>(entity =>
        {
            entity.ToTable("kot_order_items");
            entity.HasKey(i => i.OrderItemId);

            entity.HasOne(i => i.Order)
                .WithMany(o => o.Items)
                .HasForeignKey(i => i.OrderId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ============================================================
        // MERGED HOTEL MANAGEMENT ENTITY CONFIGURATIONS
        // ============================================================

        modelBuilder.Entity<DiningTable>(entity =>
        {
            entity.ToTable("dining_tables");
            entity.HasKey(t => t.Id);
            entity.Property(t => t.Id).HasColumnName("dining_table_id").ValueGeneratedOnAdd();
            entity.Property(t => t.SectionId).HasColumnName("section_id").IsRequired();
            entity.Property(t => t.Name).HasColumnName("table_number").HasMaxLength(50).IsRequired();
            entity.Property(t => t.Capacity).HasColumnName("seating_capacity").IsRequired();
            entity.Property(t => t.Status).HasColumnName("status").HasMaxLength(20).IsRequired();
            entity.Property(t => t.AssignedWaiterId).HasColumnName("assigned_waiter_id");
            entity.Property(t => t.IsActive).HasColumnName("is_active");
            entity.Property(t => t.IsDeleted).HasColumnName("is_deleted");
            entity.Property(t => t.CreatedAt).HasColumnName("created_at");
            entity.Property(t => t.UpdatedAt).HasColumnName("updated_at");
            entity.Property(t => t.CreatedBy).HasColumnName("created_by");
            entity.Property(t => t.UpdatedBy).HasColumnName("updated_by");
        });

        modelBuilder.Entity<DiningSection>(entity =>
        {
            entity.ToTable("dining_sections");
            entity.HasKey(s => s.Id);
            entity.Property(s => s.Id).HasColumnName("section_id").ValueGeneratedOnAdd();
            entity.Property(s => s.OutletId).HasColumnName("outlet_id").IsRequired();
            entity.Property(s => s.SectionName).HasColumnName("section_name").HasMaxLength(100).IsRequired();
            entity.Property(s => s.IsActive).HasColumnName("is_active");
            entity.Property(s => s.IsDeleted).HasColumnName("is_deleted");
            entity.Property(s => s.CreatedAt).HasColumnName("created_at");
            entity.Property(s => s.UpdatedAt).HasColumnName("updated_at");
            entity.Property(s => s.CreatedBy).HasColumnName("created_by");
            entity.Property(s => s.UpdatedBy).HasColumnName("updated_by");
        });

        modelBuilder.Entity<MenuCategory>(entity =>
        {
            entity.ToTable("menu_categories");
            entity.HasKey(c => c.Id);
            entity.Property(c => c.Id).HasColumnName("id");
            entity.Property(c => c.Name).HasColumnName("name").HasMaxLength(100).IsRequired();
            entity.Property(c => c.DisplayOrder).HasColumnName("display_order");
            entity.Ignore(c => c.Items);
        });

        modelBuilder.Entity<Staff>(entity =>
        {
            entity.ToTable("staff");
            entity.HasKey(s => s.Id);
            entity.Property(s => s.Id).HasColumnName("id").ValueGeneratedOnAdd();
            entity.Property(s => s.Name).HasColumnName("name").HasMaxLength(100).IsRequired();
            entity.Property(s => s.Role).HasColumnName("role").HasMaxLength(50);
            entity.Property(s => s.Phone).HasColumnName("phone").HasMaxLength(20);
            entity.Property(s => s.Shift).HasColumnName("shift").HasMaxLength(50);
            entity.Property(s => s.Status).HasColumnName("status").HasMaxLength(20);
        });

        modelBuilder.Entity<Order>(entity =>
        {
            entity.ToTable("restaurant_orders");
            entity.HasKey(o => o.Id);
            entity.Property(o => o.Id).HasColumnName("order_id").ValueGeneratedOnAdd();
            entity.Property(o => o.OrderNumber).HasColumnName("order_number").HasMaxLength(30).IsRequired();
            entity.Property(o => o.DailyOrderNumber).HasColumnName("daily_order_number").IsRequired();
            entity.Property(o => o.DailyOrderDate).HasColumnName("daily_order_date").HasColumnType("date").IsRequired();
            entity.Property(o => o.DailyOrderScopeId).HasColumnName("daily_order_scope_id").IsRequired();
            entity.Property(o => o.OutletId).HasColumnName("outlet_id").IsRequired();
            entity.Property(o => o.OrderType).HasColumnName("order_type").HasMaxLength(30).IsRequired();
            entity.Property(o => o.TableId).HasColumnName("dining_table_id");
            entity.Property(o => o.BookingId).HasColumnName("booking_id");
            entity.Property(o => o.WaiterId).HasColumnName("waiter_id");
            entity.Property(o => o.Guests).HasColumnName("guests_count").IsRequired();
            entity.Property(o => o.Status).HasColumnName("order_status").HasMaxLength(20).IsRequired();
            entity.Property(o => o.SpecialInstructions).HasColumnName("special_instructions");
            entity.Property(o => o.IsActive).HasColumnName("is_active");
            entity.Property(o => o.IsDeleted).HasColumnName("is_deleted");
            entity.Property(o => o.CreatedAt).HasColumnName("created_at");
            entity.Property(o => o.UpdatedAt).HasColumnName("updated_at");
            entity.Property(o => o.CreatedBy).HasColumnName("created_by");
            entity.Property(o => o.UpdatedBy).HasColumnName("updated_by");
            entity.Property(o => o.CustomerId).HasColumnName("customer_id");
            entity.Property(o => o.CustomerName).HasColumnName("customer_name").HasMaxLength(120);
            entity.Property(o => o.CustomerPhone).HasColumnName("customer_phone").HasMaxLength(20);
            entity.Property(o => o.CustomerEmail).HasColumnName("customer_email").HasMaxLength(120);
            entity.Property(o => o.PackagingCharge).HasColumnName("packaging_charge").HasPrecision(18, 2);
            entity.Property(o => o.FulfillmentStatus).HasColumnName("fulfillment_status").HasMaxLength(30);
            entity.Property(o => o.PaymentStatus).HasColumnName("payment_status").HasMaxLength(20);
            entity.Property(o => o.PaymentMethod).HasColumnName("payment_method").HasMaxLength(30);
            entity.Property(o => o.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(100);
            entity.Property(o => o.ServiceCharge).HasColumnName("service_charge").HasPrecision(18, 2);
            entity.Property(o => o.CancellationReason).HasColumnName("cancellation_reason").HasMaxLength(255);
            entity.Property(o => o.CancelledAt).HasColumnName("cancelled_at");
            entity.Property(o => o.CancelledBy).HasColumnName("cancelled_by");
            entity.Property(o => o.CancelledByName).HasColumnName("cancelled_by_name").HasMaxLength(120);
            entity.Property(o => o.BranchId).HasColumnName("branch_id");
            entity.HasIndex(o => new { o.BranchId, o.IdempotencyKey })
                  .HasDatabaseName("ix_restaurant_orders_branch_idempotency");
            entity.HasIndex(o => new { o.DailyOrderScopeId, o.DailyOrderDate, o.DailyOrderNumber })
                  .IsUnique()
                  .HasDatabaseName("ux_restaurant_orders_daily_number");
        });

        modelBuilder.Entity<DailyOrderSequence>(entity =>
        {
            entity.ToTable("daily_order_sequences");
            entity.HasKey(sequence => new { sequence.ScopeId, sequence.BusinessDate });
            entity.Property(sequence => sequence.ScopeId).HasColumnName("scope_id");
            entity.Property(sequence => sequence.BusinessDate).HasColumnName("business_date").HasColumnType("date");
            entity.Property(sequence => sequence.LastNumber).HasColumnName("last_number").IsRequired();
        });

        modelBuilder.Entity<Branch>(entity =>
        {
            entity.ToTable("branches");
            entity.HasKey(b => b.BranchId);
            entity.Property(b => b.BranchId).HasColumnName("branch_id").ValueGeneratedOnAdd();
            entity.Property(b => b.BranchName).HasColumnName("branch_name").HasMaxLength(150).IsRequired();
            entity.Property(b => b.Address).HasColumnName("address").HasMaxLength(255);
            entity.Property(b => b.City).HasColumnName("city").HasMaxLength(80);
            entity.Property(b => b.State).HasColumnName("state").HasMaxLength(80);
            entity.Property(b => b.Pincode).HasColumnName("pincode").HasMaxLength(10);
            entity.Property(b => b.Phone).HasColumnName("phone").HasMaxLength(20);
            entity.Property(b => b.Email).HasColumnName("email").HasMaxLength(120);
            entity.Property(b => b.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            entity.Property(b => b.DeletedAt).HasColumnName("deleted_at");
            entity.Property(b => b.CreatedAt).HasColumnName("created_at");
            entity.Property(b => b.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<OrderItem>(entity =>
        {
            entity.ToTable("order_items");
            entity.HasKey(oi => oi.Id);
            entity.Property(oi => oi.Id).HasColumnName("order_item_id").ValueGeneratedOnAdd();
            entity.Property(oi => oi.OrderId).HasColumnName("order_id").IsRequired();
            entity.Property(oi => oi.KotId).HasColumnName("kot_id").IsRequired(false);
            entity.Property(oi => oi.BotId).HasColumnName("bot_id").IsRequired(false);
            entity.Property(oi => oi.MenuItemId).HasColumnName("menu_item_id").IsRequired();
            entity.Property(oi => oi.VariantId).HasColumnName("variant_id");
            entity.Property(oi => oi.Name).HasColumnName("item_name").HasMaxLength(150).IsRequired();
            entity.Property(oi => oi.Price).HasColumnName("unit_price").HasPrecision(10, 2).IsRequired();
            entity.Property(oi => oi.Quantity).HasColumnName("quantity").IsRequired();
            entity.Property(oi => oi.TotalPrice).HasColumnName("total_price").HasPrecision(10, 2).IsRequired();
            entity.Property(oi => oi.Notes).HasColumnName("preparation_notes").HasMaxLength(255);
            entity.Property(oi => oi.KotStatus).HasColumnName("item_status").HasMaxLength(50).IsRequired();
            entity.Property(oi => oi.IsActive).HasColumnName("is_active");
            entity.Property(oi => oi.IsDeleted).HasColumnName("is_deleted");
            entity.Property(oi => oi.CreatedAt).HasColumnName("created_at");
            entity.Property(oi => oi.UpdatedAt).HasColumnName("updated_at");
            entity.Property(oi => oi.CreatedBy).HasColumnName("created_by");
            entity.Property(oi => oi.UpdatedBy).HasColumnName("updated_by");

            entity.HasOne(oi => oi.Order)
                .WithMany(o => o.Items)
                .HasForeignKey(oi => oi.OrderId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<KitchenStation>(entity =>
        {
            entity.ToTable("kitchen_stations");
            entity.HasKey(s => s.StationId);
            entity.Property(s => s.StationId).HasColumnName("station_id").ValueGeneratedOnAdd();
            entity.Property(s => s.OutletId).HasColumnName("outlet_id").IsRequired();
            entity.Property(s => s.StationName).HasColumnName("station_name").HasMaxLength(100).IsRequired();
            entity.Property(s => s.PrinterIp).HasColumnName("printer_ip").HasMaxLength(50);
            entity.Property(s => s.IsActive).HasColumnName("is_active");
            entity.Property(s => s.IsDeleted).HasColumnName("is_deleted");
            entity.Property(s => s.CreatedAt).HasColumnName("created_at");
            entity.Property(s => s.UpdatedAt).HasColumnName("updated_at");
            entity.Property(s => s.CreatedBy).HasColumnName("created_by");
            entity.Property(s => s.UpdatedBy).HasColumnName("updated_by");
        });

        modelBuilder.Entity<Invoice>(entity =>
        {
            entity.ToTable("invoices");
            entity.HasKey(i => i.InvoiceId);
            entity.Property(i => i.InvoiceId).HasColumnName("invoice_id").ValueGeneratedOnAdd();
            entity.Property(i => i.OrderId).HasColumnName("order_id").IsRequired();
            entity.HasIndex(i => i.OrderId).IsUnique();
            entity.Property(i => i.OrderNumber).HasColumnName("order_number").HasMaxLength(30);
            entity.Property(i => i.BranchId).HasColumnName("branch_id");
            entity.Property(i => i.OrderType).HasColumnName("order_type").HasMaxLength(30);
            entity.Property(i => i.CustomerName).HasColumnName("customer_name").HasMaxLength(120);
            entity.Property(i => i.CustomerPhone).HasColumnName("customer_phone").HasMaxLength(20);
            entity.Property(i => i.InvoiceNumber).HasColumnName("invoice_number").HasMaxLength(50).IsRequired();
            entity.HasIndex(i => i.InvoiceNumber).IsUnique();
            entity.Property(i => i.Subtotal).HasColumnName("subtotal").HasPrecision(18, 2);
            entity.Property(i => i.TaxableAmount).HasColumnName("taxable_amount").HasPrecision(18, 2);
            entity.Property(i => i.GstPercent).HasColumnName("gst_percent").HasPrecision(5, 2);
            entity.Property(i => i.CgstAmount).HasColumnName("cgst_amount").HasPrecision(18, 2);
            entity.Property(i => i.SgstAmount).HasColumnName("sgst_amount").HasPrecision(18, 2);
            entity.Property(i => i.TaxAmount).HasColumnName("tax_amount").HasPrecision(18, 2);
            entity.Property(i => i.DiscountAmount).HasColumnName("discount_amount").HasPrecision(18, 2);
            entity.Property(i => i.ServiceChargePercent).HasColumnName("service_charge_percent").HasPrecision(5, 2);
            entity.Property(i => i.ServiceChargeAmount).HasColumnName("service_charge_amount").HasPrecision(18, 2);
            entity.Property(i => i.RoundingAdjustment).HasColumnName("rounding_adjustment").HasPrecision(18, 2);
            entity.Property(i => i.TotalAmount).HasColumnName("total_amount").HasPrecision(18, 2);
            entity.Property(i => i.PaidAmount).HasColumnName("paid_amount").HasPrecision(18, 2);
            entity.Property(i => i.AmountPaid).HasColumnName("amount_paid").HasPrecision(18, 2);
            entity.Property(i => i.PaymentStatus).HasColumnName("payment_status").HasMaxLength(20);
            entity.Property(i => i.Status).HasColumnName("status").HasMaxLength(50).IsRequired();
            entity.Property(i => i.CreatedAt).HasColumnName("created_at");
            entity.Property(i => i.UpdatedAt).HasColumnName("updated_at");

            entity.HasMany(i => i.Payments)
                  .WithOne()
                  .HasForeignKey(p => p.InvoiceId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<InvoicePayment>(entity =>
        {
            entity.ToTable("invoice_payments");
            entity.HasKey(p => p.PaymentId);
            entity.Property(p => p.PaymentId).HasColumnName("payment_id").ValueGeneratedOnAdd();
            entity.Property(p => p.InvoiceId).HasColumnName("invoice_id").IsRequired();
            entity.Property(p => p.Amount).HasColumnName("amount").HasPrecision(18, 2);
            entity.Property(p => p.AmountPaid).HasColumnName("amount_paid").HasPrecision(18, 2);
            entity.Property(p => p.PaymentMode).HasColumnName("payment_mode").HasMaxLength(30).IsRequired();
            entity.Property(p => p.PaymentMethod).HasColumnName("payment_method").HasMaxLength(20);
            entity.Property(p => p.TransactionReference).HasColumnName("transaction_reference").HasMaxLength(100);
            entity.Property(p => p.TxnReference).HasColumnName("txn_reference").HasMaxLength(100);
            entity.Property(p => p.PaymentStatus).HasColumnName("payment_status").HasMaxLength(20);
            entity.Property(p => p.GatewayProvider).HasColumnName("gateway_provider").HasMaxLength(40);
            entity.Property(p => p.GatewayOrderId).HasColumnName("gateway_order_id").HasMaxLength(100);
            entity.Property(p => p.GatewayPaymentId).HasColumnName("gateway_payment_id").HasMaxLength(100);
            entity.Property(p => p.GatewaySignature).HasColumnName("gateway_signature").HasMaxLength(255);
            entity.Property(p => p.FailureReason).HasColumnName("failure_reason").HasMaxLength(255);
            entity.Property(p => p.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(100);
            entity.Property(p => p.PaidAt).HasColumnName("paid_at");
        });

        modelBuilder.Entity<KitchenOrderTicket>(entity =>
        {
            entity.ToTable("kitchen_order_tickets");
            entity.HasKey(k => k.Id);
            entity.Property(k => k.Id).HasColumnName("kot_id").ValueGeneratedOnAdd();
            entity.Property(k => k.KotNumber).HasColumnName("kot_number").HasMaxLength(30).IsRequired();
            entity.Property(k => k.OrderId).HasColumnName("order_id").IsRequired();
            entity.Property(k => k.StationId).HasColumnName("station_id").IsRequired();
            entity.Property(k => k.BatchNumber).HasColumnName("batch_number").IsRequired();
            entity.Property(k => k.Status).HasColumnName("status").HasMaxLength(20).IsRequired();
            entity.Property(k => k.PreparedByChefId).HasColumnName("prepared_by_chef_id");
            entity.Property(k => k.PrintedAt).HasColumnName("printed_at");
            entity.Property(k => k.CompletedAt).HasColumnName("completed_at");
            entity.Property(k => k.CookingStartedAt).HasColumnName("cooking_started_at");
            entity.Property(k => k.IsActive).HasColumnName("is_active");
            entity.Property(k => k.IsDeleted).HasColumnName("is_deleted");
            entity.Property(k => k.CreatedAt).HasColumnName("created_at");
            entity.Property(k => k.UpdatedAt).HasColumnName("updated_at");
            entity.Property(k => k.CreatedBy).HasColumnName("created_by");
            entity.Property(k => k.UpdatedBy).HasColumnName("updated_by");

            entity.HasOne(k => k.Order)
                .WithMany()
                .HasForeignKey(k => k.OrderId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ============================================================
        // SALARY PAYMENTS
        // ============================================================

        modelBuilder.Entity<SalaryPayment>(entity =>
        {
            entity.ToTable("salary_payments");
            entity.HasKey(e => e.PaymentId);
            entity.Property(e => e.PaymentId).HasColumnName("payment_id");
            entity.Property(e => e.StaffId).HasColumnName("staff_id");
            entity.Property(e => e.StaffName).HasColumnName("staff_name").HasMaxLength(100).IsRequired();
            entity.Property(e => e.RoleTitle).HasColumnName("role_title").HasMaxLength(50).IsRequired();
            entity.Property(e => e.Department).HasColumnName("department").HasMaxLength(50).IsRequired();
            entity.Property(e => e.Amount).HasColumnName("amount").HasPrecision(18, 2);
            entity.Property(e => e.PaymentDate).HasColumnName("payment_date");
            entity.Property(e => e.PaymentMonth).HasColumnName("payment_month").HasMaxLength(20).IsRequired();
            entity.Property(e => e.PaymentMethod).HasColumnName("payment_method").HasMaxLength(50).IsRequired();
            entity.Property(e => e.TransactionReference).HasColumnName("transaction_reference").HasMaxLength(100);
            entity.Property(e => e.Remarks).HasColumnName("remarks").HasMaxLength(255);
            entity.Property(e => e.Status).HasColumnName("status").HasMaxLength(50).IsRequired();
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnName("updated_at");

            entity.HasOne(e => e.StaffPerson)
                  .WithMany(s => s.SalaryPayments)
                  .HasForeignKey(e => e.StaffId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        // ============================================================
        // INVENTORY PURCHASES
        // ============================================================

        // ============================================================
        // ACCOUNTING & AUDIT (COA, JOURNAL VOUCHERS, DAILY REGISTER)
        // ============================================================

        modelBuilder.Entity<ChartOfAccount>(entity =>
        {
            entity.ToTable("chart_of_accounts");
            entity.HasKey(e => e.AccountId);
            entity.Property(e => e.AccountId).HasColumnName("account_id").ValueGeneratedOnAdd();
            entity.Property(e => e.Code).HasColumnName("code").HasMaxLength(20).IsRequired();
            entity.HasIndex(e => e.Code).IsUnique();
            entity.Property(e => e.AccountName).HasColumnName("account_name").HasMaxLength(150).IsRequired();
            entity.Property(e => e.AccountGroup).HasColumnName("account_group").HasMaxLength(40).IsRequired();
            entity.Property(e => e.AccountType).HasColumnName("account_type").HasMaxLength(80).IsRequired();
            entity.Property(e => e.NormalBalance).HasColumnName("normal_balance").HasMaxLength(15).IsRequired();
            entity.Property(e => e.Description).HasColumnName("description").HasMaxLength(500);
            entity.Property(e => e.IsSystemAccount).HasColumnName("is_system_account");
            entity.Property(e => e.IsActive).HasColumnName("is_active");
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<JournalVoucher>(entity =>
        {
            entity.ToTable("journal_vouchers");
            entity.HasKey(e => e.VoucherId);
            entity.Property(e => e.VoucherId).HasColumnName("voucher_id").ValueGeneratedOnAdd();
            entity.Property(e => e.VoucherNumber).HasColumnName("voucher_number").HasMaxLength(40).IsRequired();
            entity.HasIndex(e => e.VoucherNumber).IsUnique();
            entity.Property(e => e.VoucherDate).HasColumnName("voucher_date");
            entity.Property(e => e.VoucherType).HasColumnName("voucher_type").HasMaxLength(40).IsRequired();
            entity.Property(e => e.Narration).HasColumnName("narration").HasMaxLength(500).IsRequired();
            entity.Property(e => e.TotalAmount).HasColumnName("total_amount").HasPrecision(18, 2);
            entity.Property(e => e.CreatedBy).HasColumnName("created_by").HasMaxLength(100);
            entity.Property(e => e.Status).HasColumnName("status").HasMaxLength(20).IsRequired();
            entity.Property(e => e.VoidReason).HasColumnName("void_reason").HasMaxLength(255);
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnName("updated_at");

            entity.HasMany(v => v.Lines)
                  .WithOne(l => l.Voucher)
                  .HasForeignKey(l => l.VoucherId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<JournalVoucherLine>(entity =>
        {
            entity.ToTable("journal_voucher_lines");
            entity.HasKey(e => e.LineId);
            entity.Property(e => e.LineId).HasColumnName("line_id").ValueGeneratedOnAdd();
            entity.Property(e => e.VoucherId).HasColumnName("voucher_id").IsRequired();
            entity.Property(e => e.AccountId).HasColumnName("account_id").IsRequired();
            entity.Property(e => e.AccountCode).HasColumnName("account_code").HasMaxLength(20).IsRequired();
            entity.Property(e => e.AccountName).HasColumnName("account_name").HasMaxLength(150).IsRequired();
            entity.Property(e => e.Description).HasColumnName("description").HasMaxLength(255);
            entity.Property(e => e.DebitAmount).HasColumnName("debit_amount").HasPrecision(18, 2);
            entity.Property(e => e.CreditAmount).HasColumnName("credit_amount").HasPrecision(18, 2);

            entity.HasOne(l => l.Account)
                  .WithMany(a => a.JournalLines)
                  .HasForeignKey(l => l.AccountId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DailyCashBankRegister>(entity =>
        {
            entity.ToTable("daily_cash_bank_registers");
            entity.HasKey(e => e.RegisterId);
            entity.Property(e => e.RegisterId).HasColumnName("register_id").ValueGeneratedOnAdd();
            entity.Property(e => e.BusinessDate).HasColumnName("business_date");
            entity.HasIndex(e => e.BusinessDate).IsUnique();
            entity.Property(e => e.OpeningCashFloat).HasColumnName("opening_cash_float").HasPrecision(18, 2);
            entity.Property(e => e.OpeningBankBalance).HasColumnName("opening_bank_balance").HasPrecision(18, 2);
            entity.Property(e => e.TotalOpeningBalance).HasColumnName("total_opening_balance").HasPrecision(18, 2);
            entity.Property(e => e.PhysicalCashCount).HasColumnName("physical_cash_count").HasPrecision(18, 2);
            entity.Property(e => e.DenominationsJson).HasColumnName("denominations_json").HasMaxLength(1000);
            entity.Property(e => e.CashVariance).HasColumnName("cash_variance").HasPrecision(18, 2);
            entity.Property(e => e.ShiftStatus).HasColumnName("shift_status").HasMaxLength(20).IsRequired();
            entity.Property(e => e.ShiftOpenedAt).HasColumnName("shift_opened_at");
            entity.Property(e => e.ShiftClosedAt).HasColumnName("shift_closed_at");
            entity.Property(e => e.OpenedBy).HasColumnName("opened_by").HasMaxLength(100);
            entity.Property(e => e.ClosedBy).HasColumnName("closed_by").HasMaxLength(100);
            entity.Property(e => e.Notes).HasColumnName("notes").HasMaxLength(500);
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<InventoryPurchase>(entity =>
        {
            entity.ToTable("inventory_purchases");
            entity.HasKey(e => e.PurchaseId);
            entity.Property(e => e.PurchaseId).HasColumnName("purchase_id");
            entity.Property(e => e.IngredientId).HasColumnName("ingredient_id");
            entity.Property(e => e.ItemName).HasColumnName("item_name").HasMaxLength(150).IsRequired();
            entity.Property(e => e.Department).HasColumnName("department").HasMaxLength(50).IsRequired();
            entity.Property(e => e.Supplier).HasColumnName("supplier").HasMaxLength(150).IsRequired();
            entity.Property(e => e.Quantity).HasColumnName("quantity").HasPrecision(18, 2);
            entity.Property(e => e.UnitCost).HasColumnName("unit_cost").HasPrecision(18, 2);
            entity.Property(e => e.TotalAmount).HasColumnName("total_amount").HasPrecision(18, 2);
            entity.Property(e => e.Note).HasColumnName("note").HasMaxLength(255);
            entity.Property(e => e.PurchaseDate).HasColumnName("purchase_date");
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
        });

        modelBuilder.Entity<Reservation>(entity =>
        {
            entity.ToTable("reservations");
            entity.HasKey(e => e.ReservationId);
            entity.Property(e => e.ReservationId).HasColumnName("reservation_id").ValueGeneratedOnAdd();
            entity.Property(e => e.ReservationNumber).HasColumnName("reservation_number").HasMaxLength(30);
            entity.Property(e => e.BranchId).HasColumnName("branch_id").HasDefaultValue(1);
            entity.Property(e => e.OutletId).HasColumnName("outlet_id");
            entity.Property(e => e.CustomerId).HasColumnName("customer_id");
            entity.Property(e => e.CustomerName).HasColumnName("customer_name").HasMaxLength(100);
            entity.Property(e => e.Phone).HasColumnName("phone").HasMaxLength(20);
            entity.Property(e => e.Email).HasColumnName("email").HasMaxLength(120);
            entity.Property(e => e.TableId).HasColumnName("table_id");
            entity.Property(e => e.GuestsCount).HasColumnName("guests_count").HasDefaultValue(2);
            entity.Property(e => e.SeatingPreference).HasColumnName("seating_preference").HasMaxLength(50);
            entity.Property(e => e.ReservationDate).HasColumnName("reservation_date");
            entity.Property(e => e.ReservationTime).HasColumnName("reservation_time");
            entity.Property(e => e.SlotDurationMinutes).HasColumnName("slot_duration_minutes").HasDefaultValue(120);
            entity.Property(e => e.ReservationAmount).HasColumnName("reservation_amount").HasPrecision(18, 2);
            entity.Property(e => e.AdvanceAmount).HasColumnName("advance_amount").HasPrecision(18, 2);
            entity.Property(e => e.PaidAmount).HasColumnName("paid_amount").HasPrecision(18, 2);
            entity.Property(e => e.RemainingAmount).HasColumnName("remaining_amount").HasPrecision(18, 2);
            entity.Property(e => e.PaymentStatus).HasColumnName("payment_status").HasMaxLength(30).IsRequired();
            entity.Property(e => e.Status).HasColumnName("status").HasMaxLength(40).IsRequired();
            entity.Property(e => e.Notes).HasColumnName("notes").HasMaxLength(500);
            entity.Property(e => e.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(100);
            entity.Property(e => e.CancellationReason).HasColumnName("cancellation_reason").HasMaxLength(255);
            entity.Property(e => e.CancelledAt).HasColumnName("cancelled_at");
            entity.Property(e => e.CancelledBy).HasColumnName("cancelled_by").HasMaxLength(100);
            entity.Property(e => e.RefundAmount).HasColumnName("refund_amount").HasPrecision(18, 2);
            entity.Property(e => e.RefundStatus).HasColumnName("refund_status").HasMaxLength(30).IsRequired();
            entity.Property(e => e.RefundReference).HasColumnName("refund_reference").HasMaxLength(100);
            entity.Property(e => e.ConfirmedAt).HasColumnName("confirmed_at");
            entity.Property(e => e.ModifiedAt).HasColumnName("modified_at");
            entity.Property(e => e.CreatedBy).HasColumnName("created_by");
            entity.Property(e => e.UpdatedBy).HasColumnName("updated_by");
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<ReservationPayment>(entity =>
        {
            entity.ToTable("reservation_payments");
            entity.HasKey(e => e.PaymentId);
            entity.Property(e => e.PaymentId).HasColumnName("payment_id").ValueGeneratedOnAdd();
            entity.Property(e => e.ReservationId).HasColumnName("reservation_id").IsRequired();
            entity.Property(e => e.CustomerId).HasColumnName("customer_id");
            entity.Property(e => e.PaymentType).HasColumnName("payment_type").HasMaxLength(20).IsRequired();
            entity.Property(e => e.Amount).HasColumnName("amount").HasPrecision(18, 2);
            entity.Property(e => e.PaymentMethod).HasColumnName("payment_method").HasMaxLength(30).IsRequired();
            entity.Property(e => e.PaymentStatus).HasColumnName("payment_status").HasMaxLength(30).IsRequired();
            entity.Property(e => e.GatewayProvider).HasColumnName("gateway_provider").HasMaxLength(40);
            entity.Property(e => e.GatewayOrderId).HasColumnName("gateway_order_id").HasMaxLength(100);
            entity.Property(e => e.GatewayPaymentId).HasColumnName("gateway_payment_id").HasMaxLength(100);
            entity.Property(e => e.GatewaySignature).HasColumnName("gateway_signature").HasMaxLength(255);
            entity.Property(e => e.TransactionReference).HasColumnName("transaction_reference").HasMaxLength(100);
            entity.Property(e => e.RefundReference).HasColumnName("refund_reference").HasMaxLength(100);
            entity.Property(e => e.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(100);
            entity.Property(e => e.FailureReason).HasColumnName("failure_reason").HasMaxLength(255);
            entity.Property(e => e.PaidAt).HasColumnName("paid_at");
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<ReservationOtpToken>(entity =>
        {
            entity.ToTable("reservation_otp_tokens");
            entity.HasKey(e => e.OtpId);
            entity.Property(e => e.OtpId).HasColumnName("otp_id").ValueGeneratedOnAdd();
            entity.Property(e => e.Phone).HasColumnName("phone").HasMaxLength(20).IsRequired();
            entity.Property(e => e.OtpHash).HasColumnName("otp_hash").HasMaxLength(255).IsRequired();
            entity.Property(e => e.ExpiresAt).HasColumnName("expires_at").IsRequired();
            entity.Property(e => e.VerifiedAt).HasColumnName("verified_at");
            entity.Property(e => e.Attempts).HasColumnName("attempts");
            entity.Property(e => e.CreatedAt).HasColumnName("created_at");
        });

        // ============================================================
        // CUSTOMER AUTHENTICATION (CUSTOMERS, OTP TOKENS, REFRESH TOKENS)
        // ============================================================

        modelBuilder.Entity<Customer>(entity =>
        {
            entity.ToTable("customers");
            entity.HasKey(c => c.CustomerId);
            entity.Property(c => c.CustomerId).HasColumnName("customer_id").ValueGeneratedOnAdd();
            entity.Property(c => c.FullName).HasColumnName("full_name").HasMaxLength(120).IsRequired();
            entity.Property(c => c.Phone).HasColumnName("phone").HasMaxLength(20).IsRequired();
            entity.Property(c => c.Email).HasColumnName("email").HasMaxLength(120);
            entity.Property(c => c.PasswordHash).HasColumnName("password_hash").HasMaxLength(255);
            entity.Property(c => c.Role).HasColumnName("role").HasMaxLength(30).HasDefaultValue("Customer");
            entity.Property(c => c.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            entity.Property(c => c.IsVerified).HasColumnName("is_verified").HasDefaultValue(false);
            entity.Property(c => c.VerifiedAt).HasColumnName("verified_at");
            entity.Property(c => c.LastLogin).HasColumnName("last_login");
            entity.Property(c => c.RegisteredBranchId).HasColumnName("registered_branch_id");
            entity.Property(c => c.LoyaltyPoints).HasColumnName("loyalty_points").HasDefaultValue(0);
            entity.Property(c => c.FailedLoginAttempts).HasColumnName("failed_login_attempts").HasDefaultValue(0);
            entity.Property(c => c.LockoutUntil).HasColumnName("lockout_until");
            entity.Property(c => c.TokenVersion).HasColumnName("token_version").HasDefaultValue(1);
            entity.Property(c => c.DeletedAt).HasColumnName("deleted_at");
            entity.Property(c => c.BranchId).HasColumnName("branch_id");
            entity.Property(c => c.OutletId).HasColumnName("outlet_id");
            entity.Property(c => c.CreatedAt).HasColumnName("created_at");
            entity.Property(c => c.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<CustomerOtpToken>(entity =>
        {
            entity.ToTable("customer_otp_tokens");
            entity.HasKey(e => e.OtpId);
            entity.Property(e => e.OtpId).HasColumnName("otp_id").ValueGeneratedOnAdd();
            entity.Property(e => e.CustomerId).HasColumnName("customer_id").IsRequired();
            entity.Property(e => e.Purpose).HasColumnName("purpose").HasMaxLength(40).IsRequired();
            entity.Property(e => e.Channel).HasColumnName("channel").HasMaxLength(30).IsRequired();
            entity.Property(e => e.TargetIdentifier).HasColumnName("target_identifier").HasMaxLength(150).IsRequired();
            entity.Property(e => e.OtpHash).HasColumnName("otp_hash").HasMaxLength(255).IsRequired();
            entity.Property(e => e.ResetTokenHash).HasColumnName("reset_token_hash").HasMaxLength(128);
            entity.Property(e => e.ExpiresAt).HasColumnName("expires_at").IsRequired();
            entity.Property(e => e.VerifiedAt).HasColumnName("verified_at");
            entity.Property(e => e.UsedAt).HasColumnName("used_at");
            entity.Property(e => e.InvalidatedAt).HasColumnName("invalidated_at");
            entity.Property(e => e.Attempts).HasColumnName("attempts").HasDefaultValue(0);
            entity.Property(e => e.MaxAttempts).HasColumnName("max_attempts").HasDefaultValue(5);
            entity.Property(e => e.IpAddress).HasColumnName("ip_address").HasMaxLength(64);
            entity.Property(e => e.CreatedAt).HasColumnName("created_at").IsRequired();

            entity.HasOne(e => e.Customer)
                  .WithMany()
                  .HasForeignKey(e => e.CustomerId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CustomerRefreshToken>(entity =>
        {
            entity.ToTable("customer_refresh_tokens");
            entity.HasKey(e => e.RefreshTokenId);
            entity.Property(e => e.RefreshTokenId).HasColumnName("refresh_token_id").ValueGeneratedOnAdd();
            entity.Property(e => e.CustomerId).HasColumnName("customer_id").IsRequired();
            entity.Property(e => e.TokenHash).HasColumnName("token_hash").HasMaxLength(128).IsRequired();
            entity.HasIndex(e => e.TokenHash).IsUnique();
            entity.Property(e => e.FamilyId).HasColumnName("family_id").HasMaxLength(64).IsRequired();
            entity.Property(e => e.RememberMe).HasColumnName("remember_me").HasDefaultValue(false);
            entity.Property(e => e.ExpiresAt).HasColumnName("expires_at").IsRequired();
            entity.Property(e => e.RevokedAt).HasColumnName("revoked_at");
            entity.Property(e => e.RevokedReason).HasColumnName("revoked_reason").HasMaxLength(100);
            entity.Property(e => e.ReplacedByTokenHash).HasColumnName("replaced_by_token_hash").HasMaxLength(128);
            entity.Property(e => e.CreatedByIp).HasColumnName("created_by_ip").HasMaxLength(64);
            entity.Property(e => e.RevokedByIp).HasColumnName("revoked_by_ip").HasMaxLength(64);
            entity.Property(e => e.UserAgent).HasColumnName("user_agent").HasMaxLength(255);
            entity.Property(e => e.CreatedAt).HasColumnName("created_at").IsRequired();

            entity.HasOne(e => e.Customer)
                  .WithMany()
                  .HasForeignKey(e => e.CustomerId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // ============================================================
        // PIRNAV SAAS MULTI-TENANT ENTITIES (Phase 3.31A)
        // ============================================================

        modelBuilder.Entity<Organization>(entity =>
        {
            entity.ToTable("organizations");
            entity.HasKey(e => e.OrganizationId);
            entity.HasIndex(e => e.Slug).IsUnique();
            entity.HasIndex(e => e.Gstin);
            entity.HasIndex(e => e.Status);
        });

        modelBuilder.Entity<Restaurant>(entity =>
        {
            entity.ToTable("restaurants");
            entity.HasKey(e => e.RestaurantId);
            entity.HasIndex(e => e.Code).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
            entity.HasOne(e => e.Organization)
                  .WithMany(o => o.Restaurants)
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Branch>(entity =>
        {
            entity.HasOne(b => b.Restaurant)
                  .WithMany(r => r.Branches)
                  .HasForeignKey(b => b.RestaurantId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<UserWorkspaceAccess>(entity =>
        {
            entity.ToTable("user_workspace_access");
            entity.HasKey(e => e.UserWorkspaceAccessId);
            entity.HasIndex(e => new { e.UserId, e.OrganizationId, e.RestaurantId, e.BranchId }).IsUnique();
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Restaurant)
                  .WithMany()
                  .HasForeignKey(e => e.RestaurantId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Branch)
                  .WithMany()
                  .HasForeignKey(e => e.BranchId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RestaurantRegistration>(entity =>
        {
            entity.ToTable("restaurant_registrations");
            entity.HasKey(e => e.RestaurantRegistrationId);
            entity.HasIndex(e => new { e.Email, e.Status });
            entity.HasIndex(e => e.Gstin);
            entity.HasIndex(e => e.Status);
        });

        modelBuilder.Entity<DemoRequest>(entity =>
        {
            entity.ToTable("demo_requests");
            entity.HasKey(e => e.DemoRequestId);
            entity.HasIndex(e => e.Email);
            entity.HasIndex(e => e.Status);
        });

        modelBuilder.Entity<TenantSubscription>(entity =>
        {
            entity.ToTable("tenant_subscriptions");
            entity.HasKey(e => e.TenantSubscriptionId);
            entity.Property(e => e.MonthlyPriceInr).HasPrecision(12, 2);
            entity.HasIndex(e => new { e.OrganizationId, e.Status });
            entity.HasIndex(e => e.SubscriptionPlanId);
            entity.HasOne(e => e.Organization)
                  .WithMany(o => o.Subscriptions)
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.SubscriptionPlan)
                  .WithMany(p => p.TenantSubscriptions)
                  .HasForeignKey(e => e.SubscriptionPlanId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SubscriptionPlan>(entity =>
        {
            entity.ToTable("subscription_plans");
            entity.HasKey(e => e.SubscriptionPlanId);
            entity.Property(e => e.MonthlyPriceInr).HasPrecision(12, 2);
            entity.Property(e => e.AnnualPriceInr).HasPrecision(12, 2);
            entity.Property(e => e.AnnualDiscountPercent).HasPrecision(5, 2);
            entity.HasIndex(e => e.PlanKey).IsUnique();
            entity.HasIndex(e => new { e.IsActive, e.DisplayOrder });
        });

        modelBuilder.Entity<CustomPricingQuote>(entity =>
        {
            entity.ToTable("custom_pricing_quotes");
            entity.HasKey(e => e.CustomPricingQuoteId);
            entity.Property(e => e.BasePriceInr).HasPrecision(12, 2);
            entity.Property(e => e.ExtraBranchesCostInr).HasPrecision(12, 2);
            entity.Property(e => e.ExtraUsersCostInr).HasPrecision(12, 2);
            entity.Property(e => e.AddonsCostInr).HasPrecision(12, 2);
            entity.Property(e => e.DiscountPercent).HasPrecision(5, 2);
            entity.Property(e => e.MonthlyPriceInr).HasPrecision(12, 2);
            entity.Property(e => e.AnnualPriceInr).HasPrecision(12, 2);
            entity.HasIndex(e => e.QuoteCode).IsUnique();
            entity.HasIndex(e => new { e.OrganizationId, e.Status });
            entity.HasIndex(e => e.BasePlanId);
            entity.HasIndex(e => new { e.Status, e.CreatedAt });
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(e => e.BasePlan)
                  .WithMany(p => p.CustomPricingQuotes)
                  .HasForeignKey(e => e.BasePlanId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<RolePermission>(entity =>
        {
            entity.ToTable("role_permissions");
            entity.HasKey(e => e.RolePermissionId);
            entity.HasIndex(e => new { e.RoleId, e.PermissionKey }).IsUnique();
            entity.HasIndex(e => e.RoleKey);
            entity.HasOne(e => e.Role)
                  .WithMany()
                  .HasForeignKey(e => e.RoleId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<PlatformSetting>(entity =>
        {
            entity.ToTable("platform_settings");
            entity.HasKey(e => e.PlatformSettingId);
            entity.HasIndex(e => e.SettingKey).IsUnique();
        });

        modelBuilder.Entity<SaasBillingInvoice>(entity =>
        {
            entity.ToTable("saas_billing_invoices");
            entity.HasKey(e => e.SaasBillingInvoiceId);
            entity.HasIndex(e => e.InvoiceNumber).IsUnique();
            entity.HasIndex(e => new { e.OrganizationId, e.Status });
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<SupportTicket>(entity =>
        {
            entity.ToTable("support_tickets");
            entity.HasKey(e => e.SupportTicketId);
            entity.HasIndex(e => e.TicketNumber).IsUnique();
            entity.HasIndex(e => new { e.OrganizationId, e.Priority, e.Status });
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<SupportTicketNote>(entity =>
        {
            entity.ToTable("support_ticket_notes");
            entity.HasKey(e => e.SupportTicketNoteId);
            entity.HasOne(e => e.Ticket)
                  .WithMany(t => t.Notes)
                  .HasForeignKey(e => e.SupportTicketId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Brand>(entity =>
        {
            entity.ToTable("brands");
            entity.HasKey(e => e.BrandId);
            entity.HasIndex(e => e.BrandKey).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.Status);
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<BrandTenant>(entity =>
        {
            entity.ToTable("brand_tenants");
            entity.HasKey(e => e.BrandTenantId);
            entity.HasIndex(e => new { e.BrandId, e.OrganizationId }).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
            entity.HasOne(e => e.Brand)
                  .WithMany(b => b.BrandTenants)
                  .HasForeignKey(e => e.BrandId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<BrandRestaurant>(entity =>
        {
            entity.ToTable("brand_restaurants");
            entity.HasKey(e => e.BrandRestaurantId);
            entity.HasIndex(e => new { e.BrandId, e.RestaurantId }).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.RestaurantId);
            entity.HasOne(e => e.Brand)
                  .WithMany(b => b.BrandRestaurants)
                  .HasForeignKey(e => e.BrandId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.Restaurant)
                  .WithMany()
                  .HasForeignKey(e => e.RestaurantId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PlatformNotification>(entity =>
        {
            entity.ToTable("platform_notifications");
            entity.HasKey(e => e.NotificationId);
            entity.HasIndex(e => e.DedupeKey).IsUnique();
            entity.HasIndex(e => e.CreatedAt);
            entity.HasIndex(e => new { e.Scope, e.Status, e.CreatedAt });
            entity.HasIndex(e => new { e.Status, e.Severity, e.Category, e.CreatedAt });
            entity.HasIndex(e => new { e.OrganizationId, e.Status, e.CreatedAt });
            entity.HasIndex(e => new { e.TargetUserId, e.Status });
            entity.HasIndex(e => e.ReadAt);
            entity.HasIndex(e => e.ArchivedAt);
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<UserSession>(entity =>
        {
            entity.ToTable("user_sessions");
            entity.HasKey(e => e.UserSessionId);
            entity.HasIndex(e => e.SessionKey).IsUnique();
            entity.HasIndex(e => new { e.UserId, e.Status, e.ExpiresAt });
            entity.HasIndex(e => new { e.OrganizationId, e.Status, e.CreatedAt });
            entity.HasIndex(e => new { e.Status, e.CreatedAt });
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(e => e.RevokedByUser)
                  .WithMany()
                  .HasForeignKey(e => e.RevokedByUserId)
                  .OnDelete(DeleteBehavior.SetNull);
        });
    }
}

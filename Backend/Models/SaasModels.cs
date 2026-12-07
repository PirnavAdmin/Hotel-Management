using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace HMS.Models;

[Table("organizations")]
public class Organization
{
    [Key]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [MaxLength(160)]
    [Column("name")]
    public string Name { get; set; } = string.Empty;

    [Required]
    [MaxLength(120)]
    [Column("slug")]
    public string Slug { get; set; } = string.Empty;

    [MaxLength(20)]
    [Column("gstin")]
    public string? Gstin { get; set; }

    [MaxLength(150)]
    [Column("owner_email")]
    public string? OwnerEmail { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [Column("deleted_at")]
    public DateTime? DeletedAt { get; set; }

    public ICollection<Restaurant> Restaurants { get; set; } = new List<Restaurant>();
    public ICollection<TenantSubscription> Subscriptions { get; set; } = new List<TenantSubscription>();
}

[Table("restaurants")]
public class Restaurant
{
    [Key]
    [Column("restaurant_id")]
    public long RestaurantId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [MaxLength(160)]
    [Column("name")]
    public string Name { get; set; } = string.Empty;

    [Required]
    [MaxLength(60)]
    [Column("code")]
    public string Code { get; set; } = string.Empty;

    [MaxLength(200)]
    [Column("brand_tagline")]
    public string? BrandTagline { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [Column("deleted_at")]
    public DateTime? DeletedAt { get; set; }

    public Organization? Organization { get; set; }
    public ICollection<Branch> Branches { get; set; } = new List<Branch>();
}

[Table("user_workspace_access")]
public class UserWorkspaceAccess
{
    [Key]
    [Column("user_workspace_access_id")]
    public long UserWorkspaceAccessId { get; set; }

    [Required]
    [Column("user_id")]
    public long UserId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [Column("restaurant_id")]
    public long RestaurantId { get; set; }

    [Column("branch_id")]
    public long? BranchId { get; set; }

    [MaxLength(50)]
    [Column("scope_role")]
    public string ScopeRole { get; set; } = "Admin";

    [Column("is_default")]
    public bool IsDefault { get; set; } = false;

    [Column("is_active")]
    public bool IsActive { get; set; } = true;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public User? User { get; set; }
    public Organization? Organization { get; set; }
    public Restaurant? Restaurant { get; set; }
    public Branch? Branch { get; set; }
}

[Table("restaurant_registrations")]
public class RestaurantRegistration
{
    [Key]
    [Column("restaurant_registration_id")]
    public long RestaurantRegistrationId { get; set; }

    [Required]
    [MaxLength(160)]
    [Column("organization_name")]
    public string OrganizationName { get; set; } = string.Empty;

    [Required]
    [MaxLength(160)]
    [Column("restaurant_name")]
    public string RestaurantName { get; set; } = string.Empty;

    [Required]
    [MaxLength(160)]
    [Column("branch_name")]
    public string BranchName { get; set; } = string.Empty;

    [Required]
    [MaxLength(120)]
    [Column("owner_name")]
    public string OwnerName { get; set; } = string.Empty;

    [Required]
    [MaxLength(150)]
    [Column("email")]
    public string Email { get; set; } = string.Empty;

    [Required]
    [MaxLength(25)]
    [Column("phone")]
    public string Phone { get; set; } = string.Empty;

    [Required]
    [MaxLength(255)]
    [Column("password_hash")]
    public string PasswordHash { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    [Column("city")]
    public string City { get; set; } = string.Empty;

    [Required]
    [MaxLength(500)]
    [Column("address")]
    public string Address { get; set; } = string.Empty;

    [MaxLength(20)]
    [Column("gstin")]
    public string? Gstin { get; set; }

    [Required]
    [MaxLength(32)]
    [Column("status")]
    public string Status { get; set; } = "PendingApproval";

    [MaxLength(500)]
    [Column("rejection_reason")]
    public string? RejectionReason { get; set; }

    [Column("reviewed_by_user_id")]
    public long? ReviewedByUserId { get; set; }

    [Column("reviewed_at")]
    public DateTime? ReviewedAt { get; set; }

    [Column("provisioned_organization_id")]
    public long? ProvisionedOrganizationId { get; set; }

    [Column("provisioned_restaurant_id")]
    public long? ProvisionedRestaurantId { get; set; }

    [Column("provisioned_branch_id")]
    public long? ProvisionedBranchId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("demo_requests")]
public class DemoRequest
{
    [Key]
    [Column("demo_request_id")]
    public long DemoRequestId { get; set; }

    [Required]
    [MaxLength(120)]
    [Column("name")]
    public string Name { get; set; } = string.Empty;

    [Required]
    [MaxLength(160)]
    [Column("restaurant_or_org")]
    public string RestaurantOrOrg { get; set; } = string.Empty;

    [Required]
    [MaxLength(150)]
    [Column("email")]
    public string Email { get; set; } = string.Empty;

    [Required]
    [MaxLength(25)]
    [Column("phone")]
    public string Phone { get; set; } = string.Empty;

    [Column("branch_count")]
    public int BranchCount { get; set; } = 1;

    [MaxLength(1000)]
    [Column("message")]
    public string? Message { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "New";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("tenant_subscriptions")]
public class TenantSubscription
{
    [Key]
    [Column("tenant_subscription_id")]
    public long TenantSubscriptionId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Column("subscription_plan_id")]
    public long? SubscriptionPlanId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("plan_key")]
    public string PlanKey { get; set; } = "single-outlet";

    [Required]
    [MaxLength(100)]
    [Column("plan_name")]
    public string PlanName { get; set; } = "Single Outlet";

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Trial";

    [MaxLength(40)]
    [Column("trial_status")]
    public string TrialStatus { get; set; } = "ActiveTrial";

    [Column("branch_limit")]
    public int BranchLimit { get; set; } = 1;

    [Column("user_limit")]
    public int UserLimit { get; set; } = 15;

    [Column("enabled_modules_json", TypeName = "text")]
    public string? EnabledModulesJson { get; set; }

    [Column("monthly_price_inr", TypeName = "decimal(12,2)")]
    public decimal MonthlyPriceInr { get; set; } = 2499m;

    [Column("current_period_start")]
    public DateTime CurrentPeriodStart { get; set; } = DateTime.UtcNow;

    [Column("current_period_end")]
    public DateTime CurrentPeriodEnd { get; set; } = DateTime.UtcNow.AddDays(14);

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
    public SubscriptionPlan? SubscriptionPlan { get; set; }
}

[Table("subscription_plans")]
public class SubscriptionPlan
{
    [Key]
    [Column("subscription_plan_id")]
    public long SubscriptionPlanId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("plan_key")]
    public string PlanKey { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    [Column("plan_name")]
    public string PlanName { get; set; } = string.Empty;

    [MaxLength(500)]
    [Column("description")]
    public string? Description { get; set; }

    [Column("monthly_price_inr", TypeName = "decimal(12,2)")]
    public decimal MonthlyPriceInr { get; set; }

    [Column("annual_price_inr", TypeName = "decimal(12,2)")]
    public decimal AnnualPriceInr { get; set; }

    [Column("annual_discount_percent", TypeName = "decimal(5,2)")]
    public decimal AnnualDiscountPercent { get; set; } = 20.00m;

    [Column("branch_limit")]
    public int BranchLimit { get; set; } = 1;

    [Column("user_limit")]
    public int UserLimit { get; set; } = 15;

    [Column("trial_days")]
    public int TrialDays { get; set; } = 14;

    [Column("enabled_modules_json", TypeName = "text")]
    public string? EnabledModulesJson { get; set; }

    [Column("is_custom")]
    public bool IsCustom { get; set; }

    [Column("is_active")]
    public bool IsActive { get; set; } = true;

    [Column("display_order")]
    public int DisplayOrder { get; set; }

    [Column("created_by_user_id")]
    public long? CreatedByUserId { get; set; }

    [Column("updated_by_user_id")]
    public long? UpdatedByUserId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<TenantSubscription> TenantSubscriptions { get; set; } = new List<TenantSubscription>();
    public ICollection<CustomPricingQuote> CustomPricingQuotes { get; set; } = new List<CustomPricingQuote>();
}

[Table("custom_pricing_quotes")]
public class CustomPricingQuote
{
    [Key]
    [Column("custom_pricing_quote_id")]
    public long CustomPricingQuoteId { get; set; }

    [Required]
    [MaxLength(40)]
    [Column("quote_code")]
    public string QuoteCode { get; set; } = string.Empty;

    [Column("organization_id")]
    public long? OrganizationId { get; set; }

    [Column("base_plan_id")]
    public long? BasePlanId { get; set; }

    [MaxLength(160)]
    [Column("customer_name")]
    public string? CustomerName { get; set; }

    [MaxLength(150)]
    [Column("contact_email")]
    public string? ContactEmail { get; set; }

    [Column("branch_count")]
    public int BranchCount { get; set; } = 1;

    [Column("user_count")]
    public int UserCount { get; set; } = 15;

    [Required]
    [MaxLength(20)]
    [Column("billing_cycle")]
    public string BillingCycle { get; set; } = "monthly";

    [Column("selected_addons_json", TypeName = "text")]
    public string? SelectedAddonsJson { get; set; }

    [Column("base_price_inr", TypeName = "decimal(12,2)")]
    public decimal BasePriceInr { get; set; } = 1499.00m;

    [Column("extra_branches_cost_inr", TypeName = "decimal(12,2)")]
    public decimal ExtraBranchesCostInr { get; set; }

    [Column("extra_users_cost_inr", TypeName = "decimal(12,2)")]
    public decimal ExtraUsersCostInr { get; set; }

    [Column("addons_cost_inr", TypeName = "decimal(12,2)")]
    public decimal AddonsCostInr { get; set; }

    [Column("discount_percent", TypeName = "decimal(5,2)")]
    public decimal DiscountPercent { get; set; }

    [Column("monthly_price_inr", TypeName = "decimal(12,2)")]
    public decimal MonthlyPriceInr { get; set; }

    [Column("annual_price_inr", TypeName = "decimal(12,2)")]
    public decimal AnnualPriceInr { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Draft";

    [MaxLength(1000)]
    [Column("notes")]
    public string? Notes { get; set; }

    [Column("created_by_user_id")]
    public long? CreatedByUserId { get; set; }

    [Column("approved_by_user_id")]
    public long? ApprovedByUserId { get; set; }

    [Column("approved_at")]
    public DateTime? ApprovedAt { get; set; }

    [Column("expires_at")]
    public DateTime? ExpiresAt { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
    public SubscriptionPlan? BasePlan { get; set; }
}

[Table("user_sessions")]
public class UserSession
{
    [Key]
    [Column("user_session_id")]
    public long UserSessionId { get; set; }

    [Required]
    [MaxLength(64)]
    [Column("session_key")]
    public string SessionKey { get; set; } = "";

    [Required]
    [Column("user_id")]
    public long UserId { get; set; }

    [Column("organization_id")]
    public long? OrganizationId { get; set; }

    [Column("restaurant_id")]
    public long? RestaurantId { get; set; }

    [Column("branch_id")]
    public long? BranchId { get; set; }

    [MaxLength(60)]
    [Column("role_name")]
    public string RoleName { get; set; } = "";

    [Column("issued_at")]
    public DateTime IssuedAt { get; set; } = DateTime.UtcNow;

    [Column("expires_at")]
    public DateTime ExpiresAt { get; set; } = DateTime.UtcNow.AddHours(12);

    [Column("revoked_at")]
    public DateTime? RevokedAt { get; set; }

    [Column("revoked_by_user_id")]
    public long? RevokedByUserId { get; set; }

    [MaxLength(300)]
    [Column("revocation_reason")]
    public string? RevocationReason { get; set; }

    public User? User { get; set; }
}

[Table("brands")]
public class Brand
{
    [Key]
    [Column("brand_id")]
    public long BrandId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [MaxLength(120)]
    [Column("name")]
    public string Name { get; set; } = "";

    [Required]
    [MaxLength(80)]
    [Column("brand_key")]
    public string BrandKey { get; set; } = "";

    [MaxLength(500)]
    [Column("description")]
    public string Description { get; set; } = "";

    [MaxLength(500)]
    [Column("logo_url")]
    public string? LogoUrl { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
}

[Table("subscription_plans")]
public class SubscriptionPlan
{
    [Key]
    [Column("subscription_plan_id")]
    public long SubscriptionPlanId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("plan_key")]
    public string PlanKey { get; set; } = "";

    [Required]
    [MaxLength(100)]
    [Column("name")]
    public string Name { get; set; } = "";

    [MaxLength(500)]
    [Column("description")]
    public string Description { get; set; } = "";

    [Column("monthly_price_inr", TypeName = "decimal(12,2)")]
    public decimal MonthlyPriceInr { get; set; }

    [Column("annual_price_inr", TypeName = "decimal(12,2)")]
    public decimal AnnualPriceInr { get; set; }

    [MaxLength(10)]
    [Column("currency")]
    public string Currency { get; set; } = "INR";

    [Column("branch_limit")]
    public int BranchLimit { get; set; } = 1;

    [Column("user_limit")]
    public int UserLimit { get; set; } = 15;

    [Column("enabled_modules_json", TypeName = "text")]
    public string? EnabledModulesJson { get; set; }

    [Column("trial_days")]
    public int TrialDays { get; set; } = 14;

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("custom_pricing_quotes")]
public class CustomPricingQuote
{
    [Key]
    [Column("custom_pricing_quote_id")]
    public long CustomPricingQuoteId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [MaxLength(60)]
    [Column("plan_key")]
    public string PlanKey { get; set; } = "custom";

    [Column("monthly_price_inr", TypeName = "decimal(12,2)")]
    public decimal MonthlyPriceInr { get; set; }

    [Column("annual_price_inr", TypeName = "decimal(12,2)")]
    public decimal AnnualPriceInr { get; set; }

    [Column("branch_limit")]
    public int BranchLimit { get; set; } = 1;

    [Column("user_limit")]
    public int UserLimit { get; set; } = 15;

    [Column("enabled_modules_json", TypeName = "text")]
    public string? EnabledModulesJson { get; set; }

    [MaxLength(500)]
    [Column("internal_notes")]
    public string InternalNotes { get; set; } = "";

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
}





[Table("role_permissions")]
public class RolePermission
{
    [Key]
    [Column("role_permission_id")]
    public long RolePermissionId { get; set; }

    [Required]
    [Column("role_id")]
    public long RoleId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("role_key")]
    public string RoleKey { get; set; } = string.Empty;

    [Required]
    [MaxLength(80)]
    [Column("permission_key")]
    public string PermissionKey { get; set; } = string.Empty;

    [Column("is_granted")]
    public bool IsGranted { get; set; } = true;

    [Column("updated_by_user_id")]
    public long? UpdatedByUserId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Role? Role { get; set; }
}

[Table("platform_settings")]
public class PlatformSetting
{
    [Key]
    [Column("platform_setting_id")]
    public long PlatformSettingId { get; set; }

    [Required]
    [MaxLength(100)]
    [Column("setting_key")]
    public string SettingKey { get; set; } = "default";

    [Required]
    [MaxLength(120)]
    [Column("platform_name")]
    public string PlatformName { get; set; } = "PIRNAV";

    [Column("require_manual_approval")]
    public bool RequireManualApproval { get; set; } = true;

    [Required]
    [MaxLength(10)]
    [Column("default_currency")]
    public string DefaultCurrency { get; set; } = "INR";

    [Column("default_tax_rate", TypeName = "decimal(5,2)")]
    public decimal DefaultTaxRate { get; set; } = 5.00m;

    [Column("notify_on_registration")]
    public bool NotifyOnRegistration { get; set; } = true;

    [Column("settings_json", TypeName = "text")]
    public string? SettingsJson { get; set; }

    [Column("updated_by_user_id")]
    public long? UpdatedByUserId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("saas_billing_invoices")]
public class SaasBillingInvoice
{
    [Key]
    [Column("saas_billing_invoice_id")]
    public long SaasBillingInvoiceId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("invoice_number")]
    public string InvoiceNumber { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    [Column("plan_name")]
    public string PlanName { get; set; } = string.Empty;

    [Column("amount", TypeName = "decimal(12,2)")]
    public decimal Amount { get; set; }

    [Column("due_date")]
    public DateTime DueDate { get; set; } = DateTime.UtcNow.AddDays(7);

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Pending";

    [MaxLength(120)]
    [Column("payment_reference")]
    public string? PaymentReference { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
}

[Table("support_tickets")]
public class SupportTicket
{
    [Key]
    [Column("support_ticket_id")]
    public long SupportTicketId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [MaxLength(50)]
    [Column("ticket_number")]
    public string TicketNumber { get; set; } = string.Empty;

    [Required]
    [MaxLength(200)]
    [Column("subject")]
    public string Subject { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    [Column("priority")]
    public string Priority { get; set; } = "Medium";

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Open";

    [Column("description", TypeName = "text")]
    public string? Description { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
    public ICollection<SupportTicketNote> Notes { get; set; } = new List<SupportTicketNote>();
}

[Table("support_ticket_notes")]
public class SupportTicketNote
{
    [Key]
    [Column("support_ticket_note_id")]
    public long SupportTicketNoteId { get; set; }

    [Required]
    [Column("support_ticket_id")]
    public long SupportTicketId { get; set; }

    [Column("author_user_id")]
    public long? AuthorUserId { get; set; }

    [Required]
    [Column("note", TypeName = "text")]
    public string Note { get; set; } = string.Empty;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public SupportTicket? Ticket { get; set; }
}

[Table("brands")]
public class Brand
{
    [Key]
    [Column("brand_id")]
    public long BrandId { get; set; }

    [Column("organization_id")]
    public long? OrganizationId { get; set; }

    [Required]
    [MaxLength(160)]
    [Column("brand_name")]
    public string BrandName { get; set; } = string.Empty;

    [Required]
    [MaxLength(80)]
    [Column("brand_key")]
    public string BrandKey { get; set; } = string.Empty;

    [MaxLength(500)]
    [Column("description")]
    public string? Description { get; set; }

    [MaxLength(1000)]
    [Column("logo_url")]
    public string? LogoUrl { get; set; }

    [MaxLength(150)]
    [Column("contact_email")]
    public string? ContactEmail { get; set; }

    [MaxLength(25)]
    [Column("contact_phone")]
    public string? ContactPhone { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_by_user_id")]
    public long? CreatedByUserId { get; set; }

    [Column("updated_by_user_id")]
    public long? UpdatedByUserId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [Column("deleted_at")]
    public DateTime? DeletedAt { get; set; }

    public Organization? Organization { get; set; }
    public ICollection<BrandTenant> BrandTenants { get; set; } = new List<BrandTenant>();
    public ICollection<BrandRestaurant> BrandRestaurants { get; set; } = new List<BrandRestaurant>();
}

[Table("brand_tenants")]
public class BrandTenant
{
    [Key]
    [Column("brand_tenant_id")]
    public long BrandTenantId { get; set; }

    [Required]
    [Column("brand_id")]
    public long BrandId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Brand? Brand { get; set; }
    public Organization? Organization { get; set; }
}

[Table("brand_restaurants")]
public class BrandRestaurant
{
    [Key]
    [Column("brand_restaurant_id")]
    public long BrandRestaurantId { get; set; }

    [Required]
    [Column("brand_id")]
    public long BrandId { get; set; }

    [Required]
    [Column("organization_id")]
    public long OrganizationId { get; set; }

    [Required]
    [Column("restaurant_id")]
    public long RestaurantId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Brand? Brand { get; set; }
    public Organization? Organization { get; set; }
    public Restaurant? Restaurant { get; set; }
}

[Table("platform_notifications")]
public class PlatformNotification
{
    [Key]
    [Column("notification_id")]
    public long NotificationId { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("scope")]
    public string Scope { get; set; } = "Platform";

    [Column("organization_id")]
    public long? OrganizationId { get; set; }

    [Column("target_user_id")]
    public long? TargetUserId { get; set; }

    [Required]
    [MaxLength(200)]
    [Column("title")]
    public string Title { get; set; } = string.Empty;

    [Required]
    [MaxLength(2000)]
    [Column("message")]
    public string Message { get; set; } = string.Empty;

    [Required]
    [MaxLength(50)]
    [Column("category")]
    public string Category { get; set; } = "System";

    [Required]
    [MaxLength(20)]
    [Column("severity")]
    public string Severity { get; set; } = "INFO";

    [Required]
    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = "Unread";

    [MaxLength(60)]
    [Column("source_type")]
    public string? SourceType { get; set; }

    [Column("source_record_id")]
    public long? SourceRecordId { get; set; }

    [MaxLength(60)]
    [Column("action_module")]
    public string? ActionModule { get; set; }

    [Column("action_record_id")]
    public long? ActionRecordId { get; set; }

    [MaxLength(120)]
    [Column("dedupe_key")]
    public string? DedupeKey { get; set; }

    [Column("created_by_user_id")]
    public long? CreatedByUserId { get; set; }

    [Column("read_by_user_id")]
    public long? ReadByUserId { get; set; }

    [Column("read_at")]
    public DateTime? ReadAt { get; set; }

    [Column("archived_by_user_id")]
    public long? ArchivedByUserId { get; set; }

    [Column("archived_at")]
    public DateTime? ArchivedAt { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Organization? Organization { get; set; }
}

[Table("user_sessions")]
public class UserSession
{
    [Key]
    [Column("user_session_id")]
    public long UserSessionId { get; set; }

    [Required]
    [MaxLength(64)]
    [Column("session_key")]
    public string SessionKey { get; set; } = string.Empty;

    [Required]
    [Column("user_id")]
    public long UserId { get; set; }

    [Column("organization_id")]
    public long? OrganizationId { get; set; }

    [Column("restaurant_id")]
    public long? RestaurantId { get; set; }

    [Column("branch_id")]
    public long? BranchId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("role_name")]
    public string RoleName { get; set; } = string.Empty;

    [MaxLength(64)]
    [Column("ip_address")]
    public string? IpAddress { get; set; }

    [MaxLength(512)]
    [Column("user_agent")]
    public string? UserAgent { get; set; }

    [MaxLength(160)]
    [Column("device_summary")]
    public string? DeviceSummary { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = "Active";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("last_activity_at")]
    public DateTime LastActivityAt { get; set; } = DateTime.UtcNow;

    [Column("expires_at")]
    public DateTime ExpiresAt { get; set; }

    [Column("revoked_at")]
    public DateTime? RevokedAt { get; set; }

    [Column("revoked_by_user_id")]
    public long? RevokedByUserId { get; set; }

    [MaxLength(500)]
    [Column("revocation_reason")]
    public string? RevocationReason { get; set; }

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public User? User { get; set; }
    public Organization? Organization { get; set; }
    public User? RevokedByUser { get; set; }
}

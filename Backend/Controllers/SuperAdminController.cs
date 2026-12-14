using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using HMS.Data;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1/super-admin")]
[Authorize(Roles = "PlatformSuperAdmin")]
[Tags("SuperAdmin")]
public class SuperAdminController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly SpService? _spService;
    private readonly IConfiguration? _configuration;
    private readonly IHostEnvironment? _hostEnvironment;
    private readonly IRealtimeSyncService? _realtimeSync;
    private readonly ISuperAdminNotificationPublisher? _notificationPublisher;
    private readonly ILogger<SuperAdminController>? _logger;

    private static readonly Dictionary<string, decimal> CalculatorAddonRates =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["qr-self-service"] = 499m,
            ["kitchen-kot"] = 599m,
            ["multi-reports"] = 799m,
            ["rbac-audit"] = 999m,
            ["priority-sla"] = 1299m,
        };

    private static readonly HashSet<string> AllowedQuoteStatuses =
        new(StringComparer.OrdinalIgnoreCase)
        {
            "Draft",
            "Sent",
            "Approved",
            "Converted",
            "Rejected",
            "Expired"
        };

    public SuperAdminController(
        AppDbContext context,
        SpService? spService = null,
        IConfiguration? configuration = null,
        IHostEnvironment? hostEnvironment = null,
        IRealtimeSyncService? realtimeSync = null,
        ISuperAdminNotificationPublisher? notificationPublisher = null,
        ILogger<SuperAdminController>? logger = null)
    {
        _context = context;
        _spService = spService;
        _configuration = configuration;
        _hostEnvironment = hostEnvironment;
        _realtimeSync = realtimeSync;
        _notificationPublisher = notificationPublisher;
        _logger = logger;
    }

    private bool UseStoredProcedures => _context.Database.IsRelational() && _spService != null;

    private static bool HasColumn(DbDataReader reader, string col)
    {
        for (int i = 0; i < reader.FieldCount; i++)
        {
            if (string.Equals(reader.GetName(i), col, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static string ReadString(DbDataReader reader, string col, string fallback = "")
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? fallback : Convert.ToString(reader.GetValue(ordinal)) ?? fallback;
    }

    private static string? ReadNullableString(DbDataReader reader, string col)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? null : Convert.ToString(reader.GetValue(ordinal));
    }

    private static int ReadInt32(DbDataReader reader, string col, int fallback = 0)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? fallback : Convert.ToInt32(reader.GetValue(ordinal));
    }

    private static long ReadInt64(DbDataReader reader, string col, long fallback = 0)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? fallback : Convert.ToInt64(reader.GetValue(ordinal));
    }

    private static long? ReadNullableInt64(DbDataReader reader, string col)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? null : Convert.ToInt64(reader.GetValue(ordinal));
    }

    private static decimal ReadDecimal(DbDataReader reader, string col, decimal fallback = 0m)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? fallback : Convert.ToDecimal(reader.GetValue(ordinal));
    }

    private static bool ReadBool(DbDataReader reader, string col, bool fallback = false)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? fallback : Convert.ToBoolean(reader.GetValue(ordinal));
    }

    private static DateTime ReadDateTime(DbDataReader reader, string col)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? DateTime.UtcNow : Convert.ToDateTime(reader.GetValue(ordinal));
    }

    private static DateTime? ReadNullableDateTime(DbDataReader reader, string col)
    {
        int ordinal = reader.GetOrdinal(col);
        return reader.IsDBNull(ordinal) ? null : Convert.ToDateTime(reader.GetValue(ordinal));
    }

    public sealed class TenantUpsertDto
    {
        public string? OrganizationName { get; set; }
        public string? OwnerName { get; set; }
        public string? OwnerEmail { get; set; }
        public string? Phone { get; set; }
        public string? RestaurantName { get; set; }
        public string? BranchName { get; set; }
        public string? City { get; set; }
        public string? Gstin { get; set; }
    }

    public sealed class TenantStatusDto
    {
        public string? Status { get; set; }
        public string? Reason { get; set; }
    }

    public sealed class RejectRegistrationDto
    {
        public string? Reason { get; set; }
    }

    public sealed class BranchUpsertDto
    {
        public long? RestaurantId { get; set; }
        public string? BranchName { get; set; }
        public string? BranchCode { get; set; }
        public string? RestaurantName { get; set; }
        public string? City { get; set; }
        public string? Address { get; set; }
        public string? Phone { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public sealed class SubscriptionUpdateDto
    {
        public string? PlanId { get; set; }
        public long? SubscriptionPlanId { get; set; }
        public long? CustomPricingQuoteId { get; set; }
        public string? BillingCycle { get; set; }
    }

    public sealed class SubscriptionPlanUpsertDto
    {
        public string? PlanKey { get; set; }
        public string? PlanName { get; set; }
        public string? Description { get; set; }
        public decimal? MonthlyPriceInr { get; set; }
        public decimal? AnnualPriceInr { get; set; }
        public decimal? AnnualDiscountPercent { get; set; }
        public int? BranchLimit { get; set; }
        public int? UserLimit { get; set; }
        public int? TrialDays { get; set; }
        public string[]? EnabledModules { get; set; }
        public string? EnabledModulesJson { get; set; }
        public bool? IsCustom { get; set; }
        public bool? IsActive { get; set; }
        public int? DisplayOrder { get; set; }
    }

    public sealed class SubscriptionPlanStatusDto
    {
        public bool? IsActive { get; set; }
        public string? Status { get; set; }
    }

    public sealed class CustomPricingUpsertDto
    {
        public long? OrganizationId { get; set; }
        public long? BasePlanId { get; set; }
        public string? CustomerName { get; set; }
        public string? ContactEmail { get; set; }
        public int BranchCount { get; set; } = 1;
        public int UserCount { get; set; } = 15;
        public string? BillingCycle { get; set; }
        public string[]? SelectedAddons { get; set; }
        public string? SelectedAddonsJson { get; set; }
        public decimal? DiscountPercent { get; set; }
        public string? Status { get; set; }
        public string? Notes { get; set; }
        public DateTime? ExpiresAt { get; set; }
    }

    public sealed class CustomPricingStatusDto
    {
        public string? Status { get; set; }
        public string? Notes { get; set; }
    }

    public sealed class SupportNoteDto
    {
        public string? Note { get; set; }
    }

    public sealed class DemoRequestStatusDto
    {
        public string? Status { get; set; }
    }

    public sealed class BrandUpsertDto
    {
        public string? BrandName { get; set; }
        public string? BrandKey { get; set; }
        public string? Slug { get; set; }
        public string? Description { get; set; }
        public string? LogoUrl { get; set; }
        public string? ContactEmail { get; set; }
        public string? ContactPhone { get; set; }
        public string? Status { get; set; }
        public long? OrganizationId { get; set; }
        public long[]? OrganizationIds { get; set; }
        public long? RestaurantId { get; set; }
        public long[]? RestaurantIds { get; set; }
    }

    public sealed class BrandStatusDto
    {
        public string? Status { get; set; }
        public bool? IsActive { get; set; }
        public string? Reason { get; set; }
    }

    public sealed class NotificationCreateDto
    {
        public string? Scope { get; set; }
        public long? OrganizationId { get; set; }
        public long? TargetUserId { get; set; }
        public string? Title { get; set; }
        public string? Message { get; set; }
        public string? Category { get; set; }
        public string? Severity { get; set; }
        public string? SourceType { get; set; }
        public long? SourceRecordId { get; set; }
        public string? ActionModule { get; set; }
        public long? ActionRecordId { get; set; }
        public string? DedupeKey { get; set; }
    }

    public sealed class NotificationReadAllDto
    {
        public string? Scope { get; set; }
        public long? OrganizationId { get; set; }
        public string? Category { get; set; }
        public string? Severity { get; set; }
    }

    public sealed class SessionRevokeDto
    {
        public string? Reason { get; set; }
    }

    public sealed class RevokeUserSessionsDto
    {
        public string? Reason { get; set; }
        public long? OrganizationId { get; set; }
        public bool ExcludeCurrentSession { get; set; }
    }

    public sealed class PlatformSettingsDto
    {
        public string? PlatformName { get; set; }
        public bool RequireManualApproval { get; set; } = true;
        public string? DefaultCurrency { get; set; }
        public object? DefaultTaxRate { get; set; }
        public bool NotifyOnRegistration { get; set; } = true;
        public bool MaintenanceBannerEnabled { get; set; }
        public string? MaintenanceBannerText { get; set; }
        public bool EnableMultiBranchOnboarding { get; set; } = true;
        public bool EnableSelfServiceQr { get; set; } = true;

        public decimal GetResolvedTaxRate()
        {
            if (DefaultTaxRate == null) return 5.00m;
            string s = DefaultTaxRate.ToString() ?? "";
            if (decimal.TryParse(s, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out decimal val))
            {
                return Math.Clamp(val, 0m, 28m);
            }
            return 5.00m;
        }
    }

    private long? GetCurrentUserId()
    {
        string? raw = User.FindFirstValue("userId") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (long.TryParse(raw, out long uid) && uid > 0) return uid;
        return null;
    }

    private string GetCurrentActorName()
    {
        return User.FindFirstValue("username")
               ?? User.FindFirstValue(ClaimTypes.Name)
               ?? User.Identity?.Name
               ?? "PlatformSuperAdmin";
    }

    private static string Slugify(string value, string fallback = "tenant")
    {
        string slug = Regex.Replace((value ?? string.Empty).Trim().ToLowerInvariant(), @"[^a-z0-9]+", "-").Trim('-');
        return string.IsNullOrWhiteSpace(slug) ? fallback : slug;
    }

    private async Task<string> EnsureUniqueOrgSlugAsync(string baseName)
    {
        string root = Slugify(baseName, "org");
        string candidate = root;
        int suffix = 1;
        while (await _context.Organizations.AnyAsync(o => o.Slug == candidate))
        {
            candidate = $"{root}-{suffix++}";
        }
        return candidate;
    }

    private async Task<string> EnsureUniqueRestaurantCodeAsync(string baseName)
    {
        string root = Slugify(baseName, "rest");
        string candidate = root;
        int suffix = 1;
        while (await _context.Restaurants.AnyAsync(r => r.Code == candidate))
        {
            candidate = $"{root}-{suffix++}";
        }
        return candidate;
    }

    private async Task<string> EnsureUniqueBranchCodeAsync(string baseName)
    {
        string root = Slugify(baseName, "branch");
        string candidate = root;
        int suffix = 1;
        while (await _context.Branches.AnyAsync(b => b.BranchCode == candidate))
        {
            candidate = $"{root}-{suffix++}";
        }
        return candidate;
    }

    private async Task<string> EnsureUniqueUsernameAsync(string email, string ownerName)
    {
        string local = email.Contains('@') ? email.Split('@')[0] : ownerName;
        string root = Regex.Replace(local.ToLowerInvariant(), @"[^a-z0-9_.-]+", string.Empty);
        if (root.Length < 3) root = "owner";
        string candidate = root;
        int suffix = 1;
        while (await _context.Users.AnyAsync(u => u.UserName == candidate))
        {
            candidate = $"{root}{suffix++}";
        }
        return candidate;
    }

    private async Task RecordAuditAsync(string action, string tableName, long? recordId, string summary)
    {
        if (!_context.Database.IsRelational())
        {
            return;
        }

        try
        {
            long? uid = GetCurrentUserId();
            if (_spService != null)
            {
                await _spService.ExecuteNonQueryAsync("sp_saas_LogAudit", new Dictionary<string, object?>
                {
                    ["user_id"] = uid,
                    ["action"] = action,
                    ["table_name"] = tableName,
                    ["record_id"] = recordId,
                    ["summary"] = summary
                });
            }
            else
            {
                string jsonPayload = JsonSerializer.Serialize(new { summary });
                await _context.Database.ExecuteSqlInterpolatedAsync(
                    $"INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value, created_at) VALUES ({uid}, {action}, {tableName}, {recordId}, {jsonPayload}, {DateTime.UtcNow})");
            }
        }
        catch
        {
            // Non-blocking audit write so relational schema variations do not abort valid Super Admin actions
        }
    }

    // ============================================================
    // 1. PLATFORM DASHBOARD
    // ============================================================

    [HttpGet("dashboard/summary")]

    public async Task<IActionResult> GetDashboardSummary()
    {
        if (UseStoredProcedures)
        {
            int spTotalTenants = 0, spSuspendedTenants = 0, spActiveRestaurants = 0, spTotalBranches = 0;
            int spPendingRegs = 0, spApprovedRegs = 0, spRejectedRegs = 0, spActiveSubCount = 0;
            decimal spMrr = 4999m;
            var spRecentActivities = new List<object>();

            await _spService!.ExecuteQueryMultipleAsync(
                "sp_saas_GetDashboardSummary",
                null,
                reader =>
                {
                    if (reader.Read())
                    {
                        spTotalTenants = ReadInt32(reader, "total_tenants");
                        spSuspendedTenants = ReadInt32(reader, "suspended_tenants");
                        spActiveRestaurants = ReadInt32(reader, "active_restaurants");
                        spTotalBranches = ReadInt32(reader, "total_branches");
                        spPendingRegs = ReadInt32(reader, "pending_registrations");
                        spApprovedRegs = ReadInt32(reader, "approved_registrations");
                        spRejectedRegs = ReadInt32(reader, "rejected_registrations");
                        spActiveSubCount = ReadInt32(reader, "active_subscriptions");
                        decimal activeMrr = ReadDecimal(reader, "active_mrr");
                        decimal totalMrr = ReadDecimal(reader, "total_mrr");
                        spMrr = activeMrr > 0 ? activeMrr : (totalMrr > 0 ? totalMrr : 4999m);
                    }
                },
                reader =>
                {
                    while (reader.Read())
                    {
                        spRecentActivities.Add(new
                        {
                            id = ReadInt64(reader, "id"),
                            action = ReadString(reader, "action", "REGISTRATION"),
                            description = ReadString(reader, "description"),
                            status = ReadString(reader, "status"),
                            createdAt = ReadDateTime(reader, "created_at")
                        });
                    }
                });

            var spMrrSeries = new[]
            {
                new { label = "Jul", amount = Math.Round(spMrr * 0.5m, 0), value = Math.Round(spMrr * 0.5m, 0) },
                new { label = "Aug", amount = Math.Round(spMrr * 0.65m, 0), value = Math.Round(spMrr * 0.65m, 0) },
                new { label = "Sep", amount = Math.Round(spMrr * 0.8m, 0), value = Math.Round(spMrr * 0.8m, 0) },
                new { label = "Oct", amount = Math.Round(spMrr * 0.9m, 0), value = Math.Round(spMrr * 0.9m, 0) },
                new { label = "Nov", amount = spMrr, value = spMrr }
            };

            return Ok(new
            {
                success = true,
                data = new
                {
                    totalTenants = spTotalTenants,
                    activeRestaurants = spActiveRestaurants,
                    pendingRegistrations = spPendingRegs,
                    suspendedTenants = spSuspendedTenants,
                    totalBranches = spTotalBranches,
                    activeSubscriptions = Math.Max(spActiveSubCount, 1),
                    monthlyRecurringRevenue = spMrr,
                    mrrSeries = spMrrSeries,
                    approvalStats = new
                    {
                        pending = spPendingRegs,
                        approved = spApprovedRegs,
                        rejected = spRejectedRegs
                    },
                    recentActivities = spRecentActivities
                }
            });
        }
        int totalTenants = await _context.Organizations.CountAsync(o => o.DeletedAt == null);
        int suspendedTenants = await _context.Organizations.CountAsync(o => o.DeletedAt == null && o.Status == "Suspended");
        int activeRestaurants = await _context.Restaurants.CountAsync(r => r.DeletedAt == null && r.Status == "Active");
        int totalBranches = await _context.Branches.CountAsync(b => b.DeletedAt == null);

        int pendingRegistrations = await _context.RestaurantRegistrations.CountAsync(r => r.Status == "PendingApproval" || r.Status == "Pending");
        int approvedRegistrations = await _context.RestaurantRegistrations.CountAsync(r => r.Status == "Approved");
        int rejectedRegistrations = await _context.RestaurantRegistrations.CountAsync(r => r.Status == "Rejected");

        var activeSubs = await _context.TenantSubscriptions
            .AsNoTracking()
            .Where(s => s.Status == "Active" || s.Status == "Trial")
            .ToListAsync();

        decimal mrr = activeSubs.Where(s => s.Status == "Active").Sum(s => s.MonthlyPriceInr);
        if (mrr <= 0 && activeSubs.Count > 0)
        {
            mrr = activeSubs.Sum(s => s.MonthlyPriceInr);
        }
        if (mrr <= 0)
        {
            mrr = 4999m;
        }

        var mrrSeries = new[]
        {
            new { label = "Jul", amount = Math.Round(mrr * 0.5m, 0), value = Math.Round(mrr * 0.5m, 0) },
            new { label = "Aug", amount = Math.Round(mrr * 0.65m, 0), value = Math.Round(mrr * 0.65m, 0) },
            new { label = "Sep", amount = Math.Round(mrr * 0.8m, 0), value = Math.Round(mrr * 0.8m, 0) },
            new { label = "Oct", amount = Math.Round(mrr * 0.9m, 0), value = Math.Round(mrr * 0.9m, 0) },
            new { label = "Nov", amount = mrr, value = mrr }
        };

        var recentRegs = await _context.RestaurantRegistrations
            .AsNoTracking()
            .OrderByDescending(r => r.UpdatedAt)
            .Take(8)
            .Select(r => new
            {
                id = r.RestaurantRegistrationId,
                action = "REGISTRATION",
                description = $"{r.RestaurantName} ({r.OrganizationName}) — {r.Status}",
                status = r.Status,
                createdAt = r.UpdatedAt
            })
            .ToListAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                totalTenants,
                activeRestaurants,
                pendingRegistrations,
                suspendedTenants,
                totalBranches,
                activeSubscriptions = Math.Max(activeSubs.Count, 1),
                monthlyRecurringRevenue = mrr,
                mrrSeries,
                approvalStats = new
                {
                    pending = pendingRegistrations,
                    approved = approvedRegistrations,
                    rejected = rejectedRegistrations
                },
                recentActivities = recentRegs
            }
        });
    }

    // ============================================================
    // 2. TENANT MANAGEMENT
    // ============================================================

    [HttpGet("tenants")]

    public async Task<IActionResult> GetTenants([FromQuery] string? status)
    {
        if (UseStoredProcedures)
        {
            var spItems = await _spService!.ExecuteQueryAsync("sp_saas_GetTenants", reader =>
            {
                long orgId = ReadInt64(reader, "organization_id");
                string? ownerEmail = ReadNullableString(reader, "owner_email");
                return new
                {
                    id = orgId,
                    organizationId = orgId,
                    organizationName = ReadString(reader, "organization_name"),
                    slug = ReadString(reader, "slug"),
                    gstin = ReadNullableString(reader, "gstin"),
                    ownerName = ownerEmail ?? "Owner",
                    ownerEmail = ownerEmail ?? "—",
                    phone = ReadString(reader, "phone"),
                    restaurantName = ReadString(reader, "restaurant_name"),
                    branchName = ReadString(reader, "branch_name"),
                    city = ReadString(reader, "city"),
                    restaurantCount = ReadInt32(reader, "restaurant_count"),
                    branchCount = ReadInt32(reader, "branch_count"),
                    status = ReadString(reader, "status", "Active"),
                    createdAt = ReadDateTime(reader, "created_at")
                };
            }, new Dictionary<string, object?> { ["status"] = status });

            return Ok(new { success = true, data = spItems });
        }

        var query = _context.Organizations
            .AsNoTracking()
            .Where(o => o.DeletedAt == null);

        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "all", StringComparison.OrdinalIgnoreCase))
        {
            string normalized = status.Trim();
            query = query.Where(o => o.Status == normalized);
        }

        var orgs = await query
            .Include(o => o.Restaurants)
            .ThenInclude(r => r.Branches)
            .OrderByDescending(o => o.CreatedAt)
            .ToListAsync();

        var items = orgs.Select(o =>
        {
            var primaryRest = o.Restaurants.FirstOrDefault(r => r.DeletedAt == null);
            var primaryBranch = primaryRest?.Branches.FirstOrDefault(b => b.DeletedAt == null);
            return new
            {
                id = o.OrganizationId,
                organizationId = o.OrganizationId,
                organizationName = o.Name,
                slug = o.Slug,
                gstin = o.Gstin,
                ownerName = o.OwnerEmail ?? "Owner",
                ownerEmail = o.OwnerEmail ?? "—",
                phone = primaryBranch?.Phone ?? "",
                restaurantName = primaryRest?.Name ?? "",
                branchName = primaryBranch?.BranchName ?? "",
                city = primaryBranch?.City ?? "",
                restaurantCount = o.Restaurants.Count(r => r.DeletedAt == null),
                branchCount = o.Restaurants.Where(r => r.DeletedAt == null).SelectMany(r => r.Branches).Count(b => b.DeletedAt == null),
                status = o.Status,
                createdAt = o.CreatedAt
            };
        });

        return Ok(new { success = true, data = items });
    }

    [HttpPost("tenants")]

    public async Task<IActionResult> CreateTenant([FromBody] TenantUpsertDto? dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.OrganizationName) || string.IsNullOrWhiteSpace(dto.RestaurantName))
        {
            return BadRequest(new { success = false, message = "Organization name and restaurant name are required." });
        }

        string orgName = dto.OrganizationName.Trim();
        string restName = dto.RestaurantName.Trim();
        string branchName = string.IsNullOrWhiteSpace(dto.BranchName) ? $"{restName} Main" : dto.BranchName.Trim();
        string? ownerEmail = string.IsNullOrWhiteSpace(dto.OwnerEmail) ? null : dto.OwnerEmail.Trim().ToLowerInvariant();
        string? gstin = string.IsNullOrWhiteSpace(dto.Gstin) ? null : dto.Gstin.Trim().ToUpperInvariant();

        if (gstin != null && await _context.Organizations.AnyAsync(o => o.DeletedAt == null && o.Gstin == gstin))
        {
            return Conflict(new { success = false, message = "An organization with this GSTIN already exists." });
        }

        if (UseStoredProcedures)
        {
            string orgSlug = await EnsureUniqueOrgSlugAsync(orgName);
            string restCode = await EnsureUniqueRestaurantCodeAsync(restName);
            string branchCode = await EnsureUniqueBranchCodeAsync(branchName);
            var created = await _spService!.ExecuteQueryAsync("sp_saas_CreateTenant", reader => new
            {
                id = ReadInt64(reader, "organization_id"),
                organizationName = ReadString(reader, "organization_name"),
                ownerEmail = ReadNullableString(reader, "owner_email"),
                restaurantName = ReadString(reader, "restaurant_name"),
                branchName = ReadString(reader, "branch_name"),
                status = ReadString(reader, "status", "Active")
            }, new Dictionary<string, object?>
            {
                ["org_name"] = orgName,
                ["org_slug"] = orgSlug,
                ["owner_email"] = ownerEmail,
                ["gstin"] = gstin,
                ["rest_name"] = restName,
                ["rest_code"] = restCode,
                ["branch_name"] = branchName,
                ["branch_code"] = branchCode,
                ["city"] = dto.City?.Trim(),
                ["phone"] = dto.Phone?.Trim(),
                ["actor_user_id"] = GetCurrentUserId()
            });

            return StatusCode(201, new
            {
                success = true,
                data = created.FirstOrDefault()
            });
        }

        DateTime now = DateTime.UtcNow;
        var org = new Organization
        {
            Name = orgName,
            Slug = await EnsureUniqueOrgSlugAsync(orgName),
            OwnerEmail = ownerEmail,
            Gstin = gstin,
            Status = "Active",
            CreatedAt = now,
            UpdatedAt = now
        };
        _context.Organizations.Add(org);
        await _context.SaveChangesAsync();

        var restaurant = new Restaurant
        {
            OrganizationId = org.OrganizationId,
            Name = restName,
            Code = await EnsureUniqueRestaurantCodeAsync(restName),
            Status = "Active",
            CreatedAt = now,
            UpdatedAt = now
        };
        _context.Restaurants.Add(restaurant);
        await _context.SaveChangesAsync();

        var starterPlan = await ResolveDefaultStarterPlanAsync();
        if (starterPlan == null)
        {
            return StatusCode(500, new { success = false, message = "No active starter subscription plan is configured in subscription_plans." });
        }

        var branch = new Branch
        {
            RestaurantId = restaurant.RestaurantId,
            BranchName = branchName,
            BranchCode = await EnsureUniqueBranchCodeAsync(branchName),
            City = dto.City?.Trim(),
            Phone = dto.Phone?.Trim(),
            Email = ownerEmail,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };
        _context.Branches.Add(branch);

        int trialDays = starterPlan.TrialDays > 0 ? starterPlan.TrialDays : 14;
        _context.TenantSubscriptions.Add(new TenantSubscription
        {
            OrganizationId = org.OrganizationId,
            SubscriptionPlanId = starterPlan.SubscriptionPlanId,
            PlanKey = starterPlan.PlanKey,
            PlanName = starterPlan.PlanName,
            Status = "Trial",
            TrialStatus = "ActiveTrial",
            BranchLimit = starterPlan.BranchLimit,
            UserLimit = starterPlan.UserLimit,
            EnabledModulesJson = starterPlan.EnabledModulesJson,
            MonthlyPriceInr = starterPlan.MonthlyPriceInr,
            CurrentPeriodStart = now,
            CurrentPeriodEnd = now.AddDays(trialDays),
            CreatedAt = now,
            UpdatedAt = now
        });

        await _context.SaveChangesAsync();
        await RecordAuditAsync("CREATE", "organizations", org.OrganizationId, $"Created tenant {org.Name}");
        await _context.SaveChangesAsync();

        return StatusCode(201, new
        {
            success = true,
            data = new
            {
                id = org.OrganizationId,
                organizationName = org.Name,
                ownerEmail = org.OwnerEmail,
                restaurantName = restaurant.Name,
                branchName = branch.BranchName,
                status = org.Status
            }
        });
    }

    [HttpPut("tenants/{id:long}")]

    public async Task<IActionResult> UpdateTenant(long id, [FromBody] TenantUpsertDto? dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.OrganizationName))
        {
            return BadRequest(new { success = false, message = "Organization name is required." });
        }

        var org = await _context.Organizations
            .Include(o => o.Restaurants)
            .ThenInclude(r => r.Branches)
            .FirstOrDefaultAsync(o => o.OrganizationId == id && o.DeletedAt == null);

        if (org == null)
        {
            return NotFound(new { success = false, message = "Tenant organization not found." });
        }

        org.Name = dto.OrganizationName.Trim();
        if (!string.IsNullOrWhiteSpace(dto.OwnerEmail))
        {
            org.OwnerEmail = dto.OwnerEmail.Trim().ToLowerInvariant();
        }
        org.UpdatedAt = DateTime.UtcNow;

        var primaryRest = org.Restaurants.FirstOrDefault(r => r.DeletedAt == null);
        if (primaryRest != null && !string.IsNullOrWhiteSpace(dto.RestaurantName))
        {
            primaryRest.Name = dto.RestaurantName.Trim();
            primaryRest.UpdatedAt = DateTime.UtcNow;
        }

        var primaryBranch = primaryRest?.Branches.FirstOrDefault(b => b.DeletedAt == null);
        if (primaryBranch != null)
        {
            if (!string.IsNullOrWhiteSpace(dto.BranchName)) primaryBranch.BranchName = dto.BranchName.Trim();
            if (!string.IsNullOrWhiteSpace(dto.City)) primaryBranch.City = dto.City.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Phone)) primaryBranch.Phone = dto.Phone.Trim();
            primaryBranch.UpdatedAt = DateTime.UtcNow;
        }

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "organizations", org.OrganizationId, $"Updated tenant {org.Name}");
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                id = org.OrganizationId,
                organizationName = org.Name,
                ownerEmail = org.OwnerEmail,
                status = org.Status
            }
        });
    }

    [HttpPatch("tenants/{id:long}/status")]

    public async Task<IActionResult> SetTenantStatus(long id, [FromBody] TenantStatusDto? dto)
    {
        string targetStatus = (dto?.Status ?? string.Empty).Trim();
        if (targetStatus != "Active" && targetStatus != "Suspended" && targetStatus != "Pending")
        {
            return BadRequest(new { success = false, message = "Status must be Active, Suspended, or Pending." });
        }

        if (UseStoredProcedures)
        {
            var resultRows = await _spService!.ExecuteQueryAsync("sp_saas_SetTenantStatus", reader => new
            {
                Found = ReadInt32(reader, "found") == 1,
                Id = ReadInt64(reader, "organization_id"),
                Status = ReadString(reader, "status")
            }, new Dictionary<string, object?>
            {
                ["organization_id"] = id,
                ["status"] = targetStatus,
                ["reason"] = dto?.Reason ?? string.Empty,
                ["actor_user_id"] = GetCurrentUserId()
            });

            var row = resultRows.FirstOrDefault();
            if (row == null || !row.Found)
            {
                return NotFound(new { success = false, message = "Tenant organization not found." });
            }

            return Ok(new { success = true, data = new { id = row.Id, status = row.Status } });
        }

        var org = await _context.Organizations
            .Include(o => o.Restaurants)
            .ThenInclude(r => r.Branches)
            .FirstOrDefaultAsync(o => o.OrganizationId == id && o.DeletedAt == null);

        if (org == null)
        {
            return NotFound(new { success = false, message = "Tenant organization not found." });
        }

        DateTime now = DateTime.UtcNow;
        org.Status = targetStatus;
        org.UpdatedAt = now;

        foreach (var rest in org.Restaurants.Where(r => r.DeletedAt == null))
        {
            rest.Status = targetStatus;
            rest.UpdatedAt = now;
            foreach (var branch in rest.Branches.Where(b => b.DeletedAt == null))
            {
                branch.IsActive = targetStatus == "Active";
                branch.UpdatedAt = now;
            }
        }

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "organizations", org.OrganizationId, $"Set status={targetStatus}; reason={dto?.Reason ?? ""}");
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            data = new { id = org.OrganizationId, status = org.Status }
        });
    }

    // ============================================================
    // 3. RESTAURANT REGISTRATION QUEUE & APPROVAL WORKFLOW
    // ============================================================

    [HttpGet("registrations")]

    public async Task<IActionResult> GetRegistrations([FromQuery] string? status)
    {
        if (UseStoredProcedures)
        {
            var spItems = await _spService!.ExecuteQueryAsync("sp_saas_GetRegistrations", reader => new
            {
                id = ReadInt64(reader, "restaurant_registration_id"),
                organizationName = ReadString(reader, "organization_name"),
                restaurantName = ReadString(reader, "restaurant_name"),
                branchName = ReadString(reader, "branch_name"),
                ownerName = ReadString(reader, "owner_name"),
                email = ReadString(reader, "email"),
                phone = ReadString(reader, "phone"),
                city = ReadString(reader, "city"),
                address = ReadString(reader, "address"),
                gstin = ReadNullableString(reader, "gstin"),
                status = ReadString(reader, "status"),
                rejectionReason = ReadNullableString(reader, "rejection_reason"),
                reviewedByUserId = ReadNullableInt64(reader, "reviewed_by_user_id"),
                reviewedAt = ReadNullableDateTime(reader, "reviewed_at"),
                provisionedOrganizationId = ReadNullableInt64(reader, "provisioned_organization_id"),
                provisionedRestaurantId = ReadNullableInt64(reader, "provisioned_restaurant_id"),
                provisionedBranchId = ReadNullableInt64(reader, "provisioned_branch_id"),
                createdAt = ReadDateTime(reader, "created_at")
            }, new Dictionary<string, object?> { ["status"] = status });

            return Ok(new { success = true, data = spItems });
        }

        var query = _context.RestaurantRegistrations.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "all", StringComparison.OrdinalIgnoreCase))
        {
            string s = status.Trim();
            if (string.Equals(s, "Pending", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(r => r.Status == "PendingApproval" || r.Status == "Pending");
            }
            else
            {
                query = query.Where(r => r.Status == s);
            }
        }

        var items = await query
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new
            {
                id = r.RestaurantRegistrationId,
                organizationName = r.OrganizationName,
                restaurantName = r.RestaurantName,
                branchName = r.BranchName,
                ownerName = r.OwnerName,
                email = r.Email,
                phone = r.Phone,
                city = r.City,
                address = r.Address,
                gstin = r.Gstin,
                status = r.Status,
                rejectionReason = r.RejectionReason,
                reviewedByUserId = r.ReviewedByUserId,
                reviewedAt = r.ReviewedAt,
                provisionedOrganizationId = r.ProvisionedOrganizationId,
                provisionedRestaurantId = r.ProvisionedRestaurantId,
                provisionedBranchId = r.ProvisionedBranchId,
                createdAt = r.CreatedAt
            })
            .ToListAsync();

        return Ok(new { success = true, data = items });
    }

    [HttpPost("registrations/{id:long}/approve")]

    public async Task<IActionResult> ApproveRegistration(long id)
    {
        var registration = await _context.RestaurantRegistrations
            .FirstOrDefaultAsync(r => r.RestaurantRegistrationId == id);

        if (registration == null)
        {
            return NotFound(new { success = false, message = "Registration request not found." });
        }

        if (string.Equals(registration.Status, "Approved", StringComparison.OrdinalIgnoreCase) ||
            registration.ProvisionedOrganizationId != null)
        {
            return Conflict(new { success = false, message = "This registration has already been approved." });
        }

        if (string.Equals(registration.Status, "Rejected", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Rejected registrations cannot be approved." });
        }

        if (registration.Status != "PendingApproval" && registration.Status != "Pending")
        {
            return BadRequest(new { success = false, message = $"Registration is in unexpected status '{registration.Status}'." });
        }

        string email = registration.Email.Trim().ToLowerInvariant();
        if (await _context.Users.AnyAsync(u => u.DeletedAt == null && u.Email != null && u.Email.ToLower() == email))
        {
            return Conflict(new { success = false, message = "An active user account with this owner email already exists." });
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;

            try
            {
                var trackedReg = useTxn
                    ? await _context.RestaurantRegistrations.FirstAsync(r => r.RestaurantRegistrationId == id)
                    : registration;

                DateTime now = DateTime.UtcNow;

                var ownerRole = await _context.Roles.FirstOrDefaultAsync(r => r.RoleName == "RestaurantOwner" && r.DeletedAt == null);
                if (ownerRole == null)
                {
                    ownerRole = new Role
                    {
                        RoleName = "RestaurantOwner",
                        Description = "Primary owner of a registered restaurant organization",
                        IsActive = true,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    _context.Roles.Add(ownerRole);
                    await _context.SaveChangesAsync();
                }

                var org = new Organization
                {
                    Name = trackedReg.OrganizationName,
                    Slug = await EnsureUniqueOrgSlugAsync(trackedReg.OrganizationName),
                    Gstin = trackedReg.Gstin,
                    OwnerEmail = email,
                    Status = "Active",
                    CreatedAt = now,
                    UpdatedAt = now
                };
                _context.Organizations.Add(org);
                await _context.SaveChangesAsync();

                var restaurant = new Restaurant
                {
                    OrganizationId = org.OrganizationId,
                    Name = trackedReg.RestaurantName,
                    Code = await EnsureUniqueRestaurantCodeAsync(trackedReg.RestaurantName),
                    Status = "Active",
                    CreatedAt = now,
                    UpdatedAt = now
                };
                _context.Restaurants.Add(restaurant);
                await _context.SaveChangesAsync();

                var branch = new Branch
                {
                    RestaurantId = restaurant.RestaurantId,
                    BranchName = trackedReg.BranchName,
                    BranchCode = await EnsureUniqueBranchCodeAsync(trackedReg.BranchName),
                    City = trackedReg.City,
                    Address = trackedReg.Address,
                    Phone = trackedReg.Phone,
                    Email = email,
                    IsActive = true,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                _context.Branches.Add(branch);
                await _context.SaveChangesAsync();

                var ownerUser = new User
                {
                    RoleId = ownerRole.RoleId,
                    BranchId = branch.BranchId,
                    FullName = trackedReg.OwnerName,
                    UserName = await EnsureUniqueUsernameAsync(email, trackedReg.OwnerName),
                    Email = email,
                    Phone = trackedReg.Phone,
                    PasswordHash = trackedReg.PasswordHash,
                    IsActive = true,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                _context.Users.Add(ownerUser);
                await _context.SaveChangesAsync();

                _context.UserWorkspaceAccesses.Add(new UserWorkspaceAccess
                {
                    UserId = ownerUser.UserId,
                    OrganizationId = org.OrganizationId,
                    RestaurantId = restaurant.RestaurantId,
                    BranchId = branch.BranchId,
                    ScopeRole = "RestaurantOwner",
                    IsDefault = true,
                    IsActive = true,
                    CreatedAt = now,
                    UpdatedAt = now
                });

                var starterPlan = await ResolveDefaultStarterPlanAsync();
                if (starterPlan == null)
                {
                    if (tx != null) await tx.RollbackAsync();
                    return StatusCode(500, new { success = false, message = "No active starter subscription plan is configured in subscription_plans." });
                }

                int trialDays = starterPlan.TrialDays > 0 ? starterPlan.TrialDays : 14;
                _context.TenantSubscriptions.Add(new TenantSubscription
                {
                    OrganizationId = org.OrganizationId,
                    SubscriptionPlanId = starterPlan.SubscriptionPlanId,
                    PlanKey = starterPlan.PlanKey,
                    PlanName = starterPlan.PlanName,
                    Status = "Trial",
                    TrialStatus = "ActiveTrial",
                    BranchLimit = starterPlan.BranchLimit,
                    UserLimit = starterPlan.UserLimit,
                    EnabledModulesJson = starterPlan.EnabledModulesJson,
                    MonthlyPriceInr = starterPlan.MonthlyPriceInr,
                    CurrentPeriodStart = now,
                    CurrentPeriodEnd = now.AddDays(trialDays),
                    CreatedAt = now,
                    UpdatedAt = now
                });

                trackedReg.Status = "Approved";
                trackedReg.ReviewedByUserId = GetCurrentUserId();
                trackedReg.ReviewedAt = now;
                trackedReg.ProvisionedOrganizationId = org.OrganizationId;
                trackedReg.ProvisionedRestaurantId = restaurant.RestaurantId;
                trackedReg.ProvisionedBranchId = branch.BranchId;
                trackedReg.UpdatedAt = now;

                await _context.SaveChangesAsync();
                await RecordAuditAsync("APPROVE", "restaurant_registrations", trackedReg.RestaurantRegistrationId,
                    $"Approved {trackedReg.RestaurantName} -> Org={org.OrganizationId}, Rest={restaurant.RestaurantId}, Branch={branch.BranchId}");

                await _context.SaveChangesAsync();

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                return Ok(new
                {
                    success = true,
                    message = "Restaurant registration approved and tenant workspace provisioned.",
                    data = new
                    {
                        registrationId = trackedReg.RestaurantRegistrationId,
                        status = trackedReg.Status,
                        organizationId = org.OrganizationId,
                        restaurantId = restaurant.RestaurantId,
                        branchId = branch.BranchId,
                        ownerUserId = ownerUser.UserId,
                        reviewedByUserId = trackedReg.ReviewedByUserId,
                        reviewedAt = trackedReg.ReviewedAt
                    }
                });
            }
            catch
            {
                if (tx != null)
                {
                    await tx.RollbackAsync();
                }
                throw;
            }
        });
    }

    [HttpPost("registrations/{id:long}/reject")]

    public async Task<IActionResult> RejectRegistration(long id, [FromBody] RejectRegistrationDto? dto)
    {
        string reason = (dto?.Reason ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(reason))
        {
            return BadRequest(new { success = false, message = "A rejection reason is required." });
        }

        var registration = await _context.RestaurantRegistrations
            .FirstOrDefaultAsync(r => r.RestaurantRegistrationId == id);

        if (registration == null)
        {
            return NotFound(new { success = false, message = "Registration request not found." });
        }

        if (string.Equals(registration.Status, "Approved", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Approved registrations cannot be rejected." });
        }

        if (string.Equals(registration.Status, "Rejected", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "This registration has already been rejected." });
        }

        DateTime now = DateTime.UtcNow;
        registration.Status = "Rejected";
        registration.RejectionReason = reason;
        registration.ReviewedByUserId = GetCurrentUserId();
        registration.ReviewedAt = now;
        registration.UpdatedAt = now;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("REJECT", "restaurant_registrations", registration.RestaurantRegistrationId, $"Rejected: {reason}");
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Registration rejected.",
            data = new
            {
                registrationId = registration.RestaurantRegistrationId,
                status = registration.Status,
                rejectionReason = registration.RejectionReason,
                reviewedByUserId = registration.ReviewedByUserId,
                reviewedAt = registration.ReviewedAt
            }
        });
    }

    // ============================================================
    // 4. BRANCH MANAGEMENT
    // ============================================================

    [HttpGet("branches")]

    public async Task<IActionResult> GetBranches([FromQuery] string? status)
    {
        if (UseStoredProcedures)
        {
            var spItems = await _spService!.ExecuteQueryAsync("sp_saas_GetBranches", reader =>
            {
                long branchId = ReadInt64(reader, "branch_id");
                string branchName = ReadString(reader, "branch_name");
                bool isActive = ReadBool(reader, "is_active");
                return new
                {
                    id = branchId,
                    branchId,
                    branchName,
                    branchCode = ReadNullableString(reader, "branch_code") ?? Slugify(branchName, $"branch-{branchId}"),
                    restaurantId = ReadNullableInt64(reader, "restaurant_id"),
                    restaurantName = ReadString(reader, "restaurant_name", "Unassigned"),
                    organizationId = ReadNullableInt64(reader, "organization_id"),
                    city = ReadString(reader, "city"),
                    address = ReadString(reader, "address"),
                    phone = ReadString(reader, "phone"),
                    isActive,
                    status = isActive ? "Active" : "Inactive"
                };
            }, new Dictionary<string, object?> { ["status"] = status });

            return Ok(new { success = true, data = spItems });
        }

        var query = _context.Branches
            .AsNoTracking()
            .Include(b => b.Restaurant)
            .Where(b => b.DeletedAt == null);

        if (string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(b => b.IsActive);
        }
        else if (string.Equals(status, "Inactive", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(b => !b.IsActive);
        }

        var branches = await query.OrderBy(b => b.BranchId).ToListAsync();
        var items = branches.Select(b => new
        {
            id = b.BranchId,
            branchId = b.BranchId,
            branchName = b.BranchName,
            branchCode = b.BranchCode ?? Slugify(b.BranchName, $"branch-{b.BranchId}"),
            restaurantId = b.RestaurantId,
            restaurantName = b.Restaurant?.Name ?? "Unassigned",
            organizationId = b.Restaurant?.OrganizationId,
            city = b.City ?? "",
            address = b.Address ?? "",
            phone = b.Phone ?? "",
            isActive = b.IsActive,
            status = b.IsActive ? "Active" : "Inactive"
        });

        return Ok(new { success = true, data = items });
    }

    [HttpPost("branches")]

    public async Task<IActionResult> CreateBranch([FromBody] BranchUpsertDto? dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.BranchName))
        {
            return BadRequest(new { success = false, message = "Branch name is required." });
        }

        Restaurant? restaurant = null;
        if (dto.RestaurantId.HasValue && dto.RestaurantId.Value > 0)
        {
            restaurant = await _context.Restaurants
                .Include(r => r.Organization)
                .FirstOrDefaultAsync(r => r.RestaurantId == dto.RestaurantId.Value && r.DeletedAt == null);
        }
        else if (!string.IsNullOrWhiteSpace(dto.RestaurantName))
        {
            string restName = dto.RestaurantName.Trim();
            restaurant = await _context.Restaurants
                .Include(r => r.Organization)
                .FirstOrDefaultAsync(r => r.Name == restName && r.DeletedAt == null);
        }

        if (restaurant == null || restaurant.Organization == null || restaurant.Organization.DeletedAt != null)
        {
            return BadRequest(new { success = false, message = "A valid active restaurant association is required." });
        }

        var sub = await _context.TenantSubscriptions
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.OrganizationId == restaurant.OrganizationId);

        if (sub != null)
        {
            int currentCount = await _context.Branches
                .Include(b => b.Restaurant)
                .CountAsync(b => b.DeletedAt == null && b.Restaurant != null && b.Restaurant.OrganizationId == restaurant.OrganizationId);
            if (currentCount >= sub.BranchLimit)
            {
                return BadRequest(new
                {
                    success = false,
                    message = $"Branch limit ({sub.BranchLimit}) reached for plan '{sub.PlanName}'. Upgrade subscription first."
                });
            }
        }

        DateTime now = DateTime.UtcNow;
        string rawCode = string.IsNullOrWhiteSpace(dto.BranchCode) ? dto.BranchName : dto.BranchCode;
        var branch = new Branch
        {
            RestaurantId = restaurant.RestaurantId,
            BranchName = dto.BranchName.Trim(),
            BranchCode = await EnsureUniqueBranchCodeAsync(rawCode),
            City = dto.City?.Trim(),
            Address = dto.Address?.Trim(),
            Phone = dto.Phone?.Trim(),
            IsActive = dto.IsActive,
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.Branches.Add(branch);

        var ownerUserIds = await _context.UserWorkspaceAccesses
            .AsNoTracking()
            .Where(access =>
                access.OrganizationId == restaurant.OrganizationId &&
                access.RestaurantId == restaurant.RestaurantId &&
                access.IsActive &&
                (access.ScopeRole.ToLower() == "owner" ||
                 access.ScopeRole.ToLower() == "restaurantowner" ||
                 (access.User != null &&
                  access.User.Role != null &&
                  access.User.Role.RoleName.ToLower() == "restaurantowner")))
            .Select(access => access.UserId)
            .Distinct()
            .ToListAsync();

        string? ownerEmail = restaurant.Organization.OwnerEmail?.Trim();
        if (!string.IsNullOrWhiteSpace(ownerEmail))
        {
            long ownerUserId = await _context.Users
                .AsNoTracking()
                .Where(user =>
                    user.IsActive &&
                    user.DeletedAt == null &&
                    user.Email != null &&
                    user.Email.ToLower() == ownerEmail.ToLower() &&
                    user.Role != null &&
                    user.Role.RoleName.ToLower() == "restaurantowner")
                .Select(user => user.UserId)
                .FirstOrDefaultAsync();

            if (ownerUserId > 0 && !ownerUserIds.Contains(ownerUserId))
            {
                ownerUserIds.Add(ownerUserId);
            }
        }

        foreach (long ownerUserId in ownerUserIds)
        {
            _context.UserWorkspaceAccesses.Add(new UserWorkspaceAccess
            {
                UserId = ownerUserId,
                OrganizationId = restaurant.OrganizationId,
                RestaurantId = restaurant.RestaurantId,
                Branch = branch,
                ScopeRole = "RestaurantOwner",
                IsDefault = false,
                IsActive = true,
                CreatedAt = now,
                UpdatedAt = now
            });
        }

        await _context.SaveChangesAsync();

        await RecordAuditAsync("CREATE", "branches", branch.BranchId, $"Created branch {branch.BranchName} for Restaurant={restaurant.RestaurantId}");
        await _context.SaveChangesAsync();

        return StatusCode(201, new
        {
            success = true,
            data = new
            {
                id = branch.BranchId,
                branchName = branch.BranchName,
                branchCode = branch.BranchCode,
                restaurantId = restaurant.RestaurantId,
                restaurantName = restaurant.Name,
                organizationId = restaurant.OrganizationId,
                city = branch.City,
                isActive = branch.IsActive
            }
        });
    }

    [HttpPut("branches/{id:long}")]

    public async Task<IActionResult> UpdateBranch(long id, [FromBody] BranchUpsertDto? dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.BranchName))
        {
            return BadRequest(new { success = false, message = "Branch name is required." });
        }

        var branch = await _context.Branches
            .Include(b => b.Restaurant)
            .FirstOrDefaultAsync(b => b.BranchId == id && b.DeletedAt == null);

        if (branch == null)
        {
            return NotFound(new { success = false, message = "Branch not found." });
        }

        branch.BranchName = dto.BranchName.Trim();
        if (!string.IsNullOrWhiteSpace(dto.BranchCode))
        {
            string requestedCode = Slugify(dto.BranchCode, $"branch-{branch.BranchId}");
            bool codeTaken = await _context.Branches.AnyAsync(b => b.BranchId != id && b.BranchCode == requestedCode);
            if (codeTaken)
            {
                return Conflict(new { success = false, message = "Branch code is already in use." });
            }
            branch.BranchCode = requestedCode;
        }
        branch.City = dto.City?.Trim();
        branch.Address = dto.Address?.Trim();
        branch.Phone = dto.Phone?.Trim();
        branch.IsActive = dto.IsActive;
        branch.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "branches", branch.BranchId, $"Updated branch {branch.BranchName}");
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                id = branch.BranchId,
                branchName = branch.BranchName,
                branchCode = branch.BranchCode,
                restaurantId = branch.RestaurantId,
                restaurantName = branch.Restaurant?.Name ?? "",
                isActive = branch.IsActive
            }
        });
    }

    // ============================================================
    // 5. ROLES & PERMISSIONS MATRIX
    // ============================================================

    [HttpGet("roles/{roleKey}/permissions")]

    public async Task<IActionResult> GetRolePermissions(string roleKey)
    {
        string cleanKey = (roleKey ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanKey))
        {
            return BadRequest(new { success = false, message = "Role key is required." });
        }

        if (UseStoredProcedures)
        {
            string resolvedRoleKey = cleanKey;
            var spPermissions = new Dictionary<string, Dictionary<string, bool>>(StringComparer.OrdinalIgnoreCase);

            await _spService!.ExecuteQueryMultipleAsync(
                "sp_saas_GetRolePermissions",
                new Dictionary<string, object?> { ["role_key"] = cleanKey },
                reader =>
                {
                    if (reader.Read())
                    {
                        resolvedRoleKey = ReadString(reader, "role_key", cleanKey);
                    }
                },
                reader =>
                {
                    while (reader.Read())
                    {
                        string permName = ReadString(reader, "permission_name");
                        bool isGranted = ReadBool(reader, "is_granted");
                        int dot = permName.LastIndexOf('.');
                        if (dot <= 0 || dot >= permName.Length - 1) continue;
                        string mod = permName[..dot];
                        string act = permName[(dot + 1)..].ToLowerInvariant();
                        if (!spPermissions.TryGetValue(mod, out var actMap))
                        {
                            actMap = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
                            spPermissions[mod] = actMap;
                        }
                        actMap[act] = isGranted;
                    }
                });

            return Ok(new
            {
                success = true,
                data = new
                {
                    roleKey = resolvedRoleKey,
                    permissions = spPermissions
                }
            });
        }

        var role = await _context.Roles
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.DeletedAt == null && r.RoleName.ToLower() == cleanKey.ToLower());

        var rows = role != null
            ? await _context.RolePermissions
                .AsNoTracking()
                .Where(rp => rp.RoleId == role.RoleId)
                .ToListAsync()
            : await _context.RolePermissions
                .AsNoTracking()
                .Where(rp => rp.RoleKey.ToLower() == cleanKey.ToLower())
                .ToListAsync();

        var permissions = new Dictionary<string, Dictionary<string, bool>>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in rows)
        {
            int dot = row.PermissionKey.LastIndexOf('.');
            if (dot <= 0 || dot >= row.PermissionKey.Length - 1) continue;
            string mod = row.PermissionKey[..dot];
            string act = row.PermissionKey[(dot + 1)..].ToLowerInvariant();
            if (!permissions.TryGetValue(mod, out var actMap))
            {
                actMap = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
                permissions[mod] = actMap;
            }
            actMap[act] = row.IsGranted;
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                roleKey = role?.RoleName ?? cleanKey,
                permissions
            }
        });
    }

    [HttpPut("roles/{roleKey}/permissions")]

    public async Task<IActionResult> SaveRolePermissions(string roleKey, [FromBody] Dictionary<string, Dictionary<string, bool>>? matrix)
    {
        string cleanKey = (roleKey ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanKey) || matrix == null)
        {
            return BadRequest(new { success = false, message = "Role key and permissions matrix are required." });
        }

        if (UseStoredProcedures)
        {
            long spRoleId = 0;
            string spRoleKey = cleanKey;
            long? spActorId = GetCurrentUserId();

            foreach (var (moduleName, actions) in matrix)
            {
                if (actions == null) continue;
                foreach (var (actionName, isGranted) in actions)
                {
                    string permKey = $"{moduleName}.{actionName}";
                    var rows = await _spService!.ExecuteQueryAsync("sp_saas_UpsertRolePermission", reader => new
                    {
                        RoleId = ReadInt64(reader, "role_id"),
                        RoleKey = ReadString(reader, "role_key", cleanKey)
                    }, new Dictionary<string, object?>
                    {
                        ["role_key"] = cleanKey,
                        ["permission_name"] = permKey,
                        ["module"] = moduleName,
                        ["is_granted"] = isGranted ? 1 : 0,
                        ["actor_user_id"] = spActorId
                    });
                    if (rows.Count > 0)
                    {
                        spRoleId = rows[0].RoleId;
                        spRoleKey = rows[0].RoleKey;
                    }
                }
            }

            await RecordAuditAsync("UPDATE", "role_permissions", spRoleId > 0 ? spRoleId : null, $"Updated permissions for role {spRoleKey}");
            return Ok(new { success = true, data = new { roleId = spRoleId, roleKey = spRoleKey } });
        }

        var role = await _context.Roles.FirstOrDefaultAsync(r =>
            r.DeletedAt == null && r.RoleName.ToLower() == cleanKey.ToLower());

        DateTime now = DateTime.UtcNow;
        if (role == null)
        {
            role = new Role
            {
                RoleName = cleanKey,
                Description = $"Custom platform role ({cleanKey})",
                IsActive = true,
                CreatedAt = now,
                UpdatedAt = now
            };
            _context.Roles.Add(role);
            await _context.SaveChangesAsync();
        }

        var existing = await _context.RolePermissions
            .Where(rp => rp.RoleId == role.RoleId)
            .ToListAsync();
        var existingByKey = existing.ToDictionary(rp => rp.PermissionKey, StringComparer.OrdinalIgnoreCase);

        long? actorId = GetCurrentUserId();
        foreach (var (moduleName, actions) in matrix)
        {
            if (actions == null) continue;
            foreach (var (actionName, isGranted) in actions)
            {
                string permKey = $"{moduleName}.{actionName}";
                if (existingByKey.TryGetValue(permKey, out var row))
                {
                    row.IsGranted = isGranted;
                    row.UpdatedByUserId = actorId;
                    row.UpdatedAt = now;
                }
                else
                {
                    _context.RolePermissions.Add(new RolePermission
                    {
                        RoleId = role.RoleId,
                        RoleKey = role.RoleName,
                        PermissionKey = permKey,
                        IsGranted = isGranted,
                        UpdatedByUserId = actorId,
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }
            }
        }

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "role_permissions", role.RoleId, $"Updated permissions for role {role.RoleName}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { roleId = role.RoleId, roleKey = role.RoleName } });
    }

    // ============================================================
    // 6. SUBSCRIPTION PLANS, CUSTOM PRICING & SUBSCRIPTION MANAGEMENT
    // ============================================================

    private async Task<SubscriptionPlan?> ResolveDefaultStarterPlanAsync()
    {
        return await _context.SubscriptionPlans
            .AsNoTracking()
            .Where(p => p.IsActive)
            .OrderByDescending(p => p.PlanKey == "single-outlet")
            .ThenBy(p => p.DisplayOrder)
            .ThenBy(p => p.SubscriptionPlanId)
            .FirstOrDefaultAsync();
    }

    private static string[] ParseStringArrayJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return Array.Empty<string>();
        }

        try
        {
            var parsed = JsonSerializer.Deserialize<string[]>(json);
            return parsed?.Where(x => !string.IsNullOrWhiteSpace(x))
                         .Select(x => x.Trim())
                         .Distinct(StringComparer.OrdinalIgnoreCase)
                         .ToArray()
                   ?? Array.Empty<string>();
        }
        catch
        {
            return Array.Empty<string>();
        }
    }

    private static (bool Valid, string? NormalizedJson, string? ErrorMessage) NormalizeStringListInput(
        string[]? items,
        string? rawJson,
        string fieldLabel)
    {
        if (items != null)
        {
            var cleaned = items
                .Where(x => !string.IsNullOrWhiteSpace(x))
                .Select(x => x.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray();
            return (true, JsonSerializer.Serialize(cleaned), null);
        }

        if (!string.IsNullOrWhiteSpace(rawJson))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<string[]>(rawJson);
                if (parsed == null)
                {
                    return (false, null, $"{fieldLabel} must be a JSON string array.");
                }
                var cleaned = parsed
                    .Where(x => !string.IsNullOrWhiteSpace(x))
                    .Select(x => x.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToArray();
                return (true, JsonSerializer.Serialize(cleaned), null);
            }
            catch
            {
                return (false, null, $"{fieldLabel} must be a valid JSON string array.");
            }
        }

        return (true, null, null);
    }

    private static decimal CalculateAnnualPriceInr(decimal monthlyPriceInr, decimal discountPercent)
    {
        decimal annual = monthlyPriceInr * 12m * (1m - (discountPercent / 100m));
        return decimal.Round(Math.Max(0m, annual), 2, MidpointRounding.AwayFromZero);
    }

    private static object MapPlanResponse(SubscriptionPlan p)
    {
        return new
        {
            id = p.SubscriptionPlanId,
            planKey = p.PlanKey,
            planName = p.PlanName,
            description = p.Description,
            monthlyPriceInr = p.MonthlyPriceInr,
            annualPriceInr = p.AnnualPriceInr,
            annualDiscountPercent = p.AnnualDiscountPercent,
            branchLimit = p.BranchLimit,
            userLimit = p.UserLimit,
            trialDays = p.TrialDays,
            enabledModules = ParseStringArrayJson(p.EnabledModulesJson),
            enabledModulesJson = p.EnabledModulesJson,
            isCustom = p.IsCustom,
            isActive = p.IsActive,
            status = p.IsActive ? "Active" : "Inactive",
            displayOrder = p.DisplayOrder,
            createdAt = p.CreatedAt,
            updatedAt = p.UpdatedAt
        };
    }

    private static object MapQuoteResponse(CustomPricingQuote q)
    {
        return new
        {
            id = q.CustomPricingQuoteId,
            quoteCode = q.QuoteCode,
            organizationId = q.OrganizationId,
            organizationName = q.Organization?.Name,
            basePlanId = q.BasePlanId,
            basePlanKey = q.BasePlan?.PlanKey,
            customerName = q.CustomerName,
            contactEmail = q.ContactEmail,
            branchCount = q.BranchCount,
            userCount = q.UserCount,
            billingCycle = q.BillingCycle,
            selectedAddons = ParseStringArrayJson(q.SelectedAddonsJson),
            selectedAddonsJson = q.SelectedAddonsJson,
            basePriceInr = q.BasePriceInr,
            extraBranchesCostInr = q.ExtraBranchesCostInr,
            extraUsersCostInr = q.ExtraUsersCostInr,
            addonsCostInr = q.AddonsCostInr,
            discountPercent = q.DiscountPercent,
            monthlyPriceInr = q.MonthlyPriceInr,
            annualPriceInr = q.AnnualPriceInr,
            status = q.Status,
            notes = q.Notes,
            approvedByUserId = q.ApprovedByUserId,
            approvedAt = q.ApprovedAt,
            expiresAt = q.ExpiresAt,
            createdAt = q.CreatedAt,
            updatedAt = q.UpdatedAt
        };
    }

    private static (bool Valid, string NormalizedCycle, string[] Addons, decimal BasePrice, decimal ExtraBranchesCost, decimal ExtraUsersCost, decimal AddonsCost, decimal DiscountPercent, decimal MonthlyTotal, decimal AnnualTotal, string? ErrorMessage)
        ComputeAuthoritativeCustomQuote(CustomPricingUpsertDto dto, SubscriptionPlan? basePlan)
    {
        if (dto.BranchCount < 1 || dto.BranchCount > 1000)
        {
            return (false, "", Array.Empty<string>(), 0m, 0m, 0m, 0m, 0m, 0m, 0m, "branchCount must be between 1 and 1000.");
        }

        if (dto.UserCount < 1 || dto.UserCount > 10000)
        {
            return (false, "", Array.Empty<string>(), 0m, 0m, 0m, 0m, 0m, 0m, 0m, "userCount must be between 1 and 10000.");
        }

        string cycle = string.IsNullOrWhiteSpace(dto.BillingCycle)
            ? "monthly"
            : dto.BillingCycle.Trim().ToLowerInvariant();
        if (cycle != "monthly" && cycle != "annual")
        {
            return (false, "", Array.Empty<string>(), 0m, 0m, 0m, 0m, 0m, 0m, 0m, "billingCycle must be 'monthly' or 'annual'.");
        }

        var (addonsValid, addonsJson, addonsErr) = NormalizeStringListInput(dto.SelectedAddons, dto.SelectedAddonsJson, "selectedAddons");
        if (!addonsValid)
        {
            return (false, "", Array.Empty<string>(), 0m, 0m, 0m, 0m, 0m, 0m, 0m, addonsErr);
        }

        string[] addons = ParseStringArrayJson(addonsJson);
        decimal addonsCost = 0m;
        foreach (string addon in addons)
        {
            if (!CalculatorAddonRates.TryGetValue(addon, out decimal rate))
            {
                return (false, "", Array.Empty<string>(), 0m, 0m, 0m, 0m, 0m, 0m, 0m, $"Unknown pricing add-on '{addon}'.");
            }
            addonsCost += rate;
        }

        decimal defaultDiscount = cycle == "annual" ? 20.00m : 0.00m;
        decimal discountPercent = dto.DiscountPercent ?? defaultDiscount;
        if (discountPercent < 0m || discountPercent > 50m)
        {
            return (false, "", Array.Empty<string>(), 0m, 0m, 0m, 0m, 0m, 0m, 0m, "discountPercent must be between 0 and 50.");
        }

        decimal basePrice = basePlan != null && basePlan.MonthlyPriceInr > 0m
            ? basePlan.MonthlyPriceInr
            : 1499.00m;
        decimal extraBranchesCost = Math.Max(0, dto.BranchCount - 1) * 800.00m;
        decimal extraUsersCost = Math.Max(0, dto.UserCount - 10) * 40.00m;
        decimal rawMonthly = basePrice + extraBranchesCost + extraUsersCost + addonsCost;

        decimal effectiveMonthly = decimal.Round(rawMonthly * (1m - (discountPercent / 100m)), 2, MidpointRounding.AwayFromZero);
        decimal annualTotal = decimal.Round(effectiveMonthly * 12m, 2, MidpointRounding.AwayFromZero);

        return (true, cycle, addons, basePrice, extraBranchesCost, extraUsersCost, addonsCost, discountPercent, effectiveMonthly, annualTotal, null);
    }

    [HttpGet("plans")]
    public async Task<IActionResult> GetPlans([FromQuery] bool includeInactive = true, [FromQuery] string? status = null)
    {
        var query = _context.SubscriptionPlans.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (status.Equals("Active", StringComparison.OrdinalIgnoreCase))
                query = query.Where(p => p.IsActive);
            else if (status.Equals("Inactive", StringComparison.OrdinalIgnoreCase))
                query = query.Where(p => !p.IsActive);
        }
        else if (!includeInactive)
        {
            query = query.Where(p => p.IsActive);
        }

        var plans = await query
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.SubscriptionPlanId)
            .ToListAsync();

        return Ok(new { success = true, data = plans.Select(MapPlanResponse) });
    }

    [HttpPost("plans")]
    public async Task<IActionResult> CreatePlan([FromBody] SubscriptionPlanUpsertDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Plan payload is required." });
        }

        string planKey = (dto.PlanKey ?? string.Empty).Trim().ToLowerInvariant();
        string planName = (dto.PlanName ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(planKey) || !Regex.IsMatch(planKey, @"^[a-z0-9][a-z0-9-]{1,58}$"))
        {
            return BadRequest(new { success = false, message = "planKey must be 2-59 lowercase alphanumeric or hyphen characters." });
        }

        if (string.IsNullOrWhiteSpace(planName) || planName.Length > 100)
        {
            return BadRequest(new { success = false, message = "Valid planName (1-100 chars) is required." });
        }

        decimal monthlyPrice = dto.MonthlyPriceInr ?? 0m;
        decimal annualDiscount = dto.AnnualDiscountPercent ?? 20.00m;
        int branchLimit = dto.BranchLimit ?? 1;
        int userLimit = dto.UserLimit ?? 15;
        int trialDays = dto.TrialDays ?? 14;

        if (monthlyPrice < 0m || (dto.AnnualPriceInr.HasValue && dto.AnnualPriceInr.Value < 0m))
        {
            return BadRequest(new { success = false, message = "Plan prices cannot be negative." });
        }
        if (annualDiscount < 0m || annualDiscount > 100m)
        {
            return BadRequest(new { success = false, message = "annualDiscountPercent must be between 0 and 100." });
        }
        if (branchLimit < 1 || userLimit < 1 || trialDays < 0)
        {
            return BadRequest(new { success = false, message = "branchLimit and userLimit must be >= 1, and trialDays must be >= 0." });
        }

        var (modulesOk, modulesJson, modulesErr) = NormalizeStringListInput(dto.EnabledModules, dto.EnabledModulesJson, "enabledModules");
        if (!modulesOk)
        {
            return BadRequest(new { success = false, message = modulesErr });
        }

        bool duplicate = await _context.SubscriptionPlans.AnyAsync(p => p.PlanKey == planKey);
        if (duplicate)
        {
            return Conflict(new { success = false, message = $"Subscription plan key '{planKey}' already exists." });
        }

        DateTime now = DateTime.UtcNow;
        long? actorId = GetCurrentUserId();
        decimal annualPrice = dto.AnnualPriceInr.HasValue
            ? decimal.Round(dto.AnnualPriceInr.Value, 2, MidpointRounding.AwayFromZero)
            : CalculateAnnualPriceInr(monthlyPrice, annualDiscount);

        var entity = new SubscriptionPlan
        {
            PlanKey = planKey,
            PlanName = planName,
            Description = dto.Description?.Trim(),
            MonthlyPriceInr = decimal.Round(monthlyPrice, 2, MidpointRounding.AwayFromZero),
            AnnualDiscountPercent = decimal.Round(annualDiscount, 2, MidpointRounding.AwayFromZero),
            AnnualPriceInr = annualPrice,
            BranchLimit = branchLimit,
            UserLimit = userLimit,
            TrialDays = trialDays,
            EnabledModulesJson = modulesJson ?? "[]",
            IsCustom = dto.IsCustom ?? false,
            IsActive = dto.IsActive ?? true,
            DisplayOrder = dto.DisplayOrder ?? 0,
            CreatedByUserId = actorId,
            UpdatedByUserId = actorId,
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.SubscriptionPlans.Add(entity);
        await _context.SaveChangesAsync();
        await RecordAuditAsync("CREATE", "subscription_plans", entity.SubscriptionPlanId, $"Created plan {entity.PlanKey} ({entity.PlanName})");
        await _context.SaveChangesAsync();

        return StatusCode(201, new { success = true, data = MapPlanResponse(entity) });
    }

    [HttpPut("plans/{id:long}")]
    public async Task<IActionResult> UpdatePlan(long id, [FromBody] SubscriptionPlanUpsertDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Plan payload is required." });
        }

        var entity = await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.SubscriptionPlanId == id);
        if (entity == null)
        {
            return NotFound(new { success = false, message = "Subscription plan not found." });
        }

        if (!string.IsNullOrWhiteSpace(dto.PlanKey))
        {
            string nextKey = dto.PlanKey.Trim().ToLowerInvariant();
            if (!Regex.IsMatch(nextKey, @"^[a-z0-9][a-z0-9-]{1,58}$"))
            {
                return BadRequest(new { success = false, message = "planKey must be 2-59 lowercase alphanumeric or hyphen characters." });
            }

            if (!string.Equals(nextKey, entity.PlanKey, StringComparison.OrdinalIgnoreCase))
            {
                bool collision = await _context.SubscriptionPlans.AnyAsync(p => p.PlanKey == nextKey && p.SubscriptionPlanId != id);
                if (collision)
                {
                    return Conflict(new { success = false, message = $"Subscription plan key '{nextKey}' already exists." });
                }
                entity.PlanKey = nextKey;
            }
        }

        if (dto.PlanName != null)
        {
            string trimmedName = dto.PlanName.Trim();
            if (string.IsNullOrWhiteSpace(trimmedName) || trimmedName.Length > 100)
            {
                return BadRequest(new { success = false, message = "Valid planName (1-100 chars) is required." });
            }
            entity.PlanName = trimmedName;
        }

        if (dto.Description != null) entity.Description = dto.Description.Trim();

        decimal nextMonthly = dto.MonthlyPriceInr ?? entity.MonthlyPriceInr;
        decimal nextDiscount = dto.AnnualDiscountPercent ?? entity.AnnualDiscountPercent;
        if (nextMonthly < 0m || (dto.AnnualPriceInr.HasValue && dto.AnnualPriceInr.Value < 0m))
        {
            return BadRequest(new { success = false, message = "Plan prices cannot be negative." });
        }
        if (nextDiscount < 0m || nextDiscount > 100m)
        {
            return BadRequest(new { success = false, message = "annualDiscountPercent must be between 0 and 100." });
        }

        int nextBranchLimit = dto.BranchLimit ?? entity.BranchLimit;
        int nextUserLimit = dto.UserLimit ?? entity.UserLimit;
        int nextTrialDays = dto.TrialDays ?? entity.TrialDays;
        if (nextBranchLimit < 1 || nextUserLimit < 1 || nextTrialDays < 0)
        {
            return BadRequest(new { success = false, message = "branchLimit and userLimit must be >= 1, and trialDays must be >= 0." });
        }

        if (dto.EnabledModules != null || dto.EnabledModulesJson != null)
        {
            var (modulesOk, modulesJson, modulesErr) = NormalizeStringListInput(dto.EnabledModules, dto.EnabledModulesJson, "enabledModules");
            if (!modulesOk)
            {
                return BadRequest(new { success = false, message = modulesErr });
            }
            entity.EnabledModulesJson = modulesJson ?? "[]";
        }

        entity.MonthlyPriceInr = decimal.Round(nextMonthly, 2, MidpointRounding.AwayFromZero);
        entity.AnnualDiscountPercent = decimal.Round(nextDiscount, 2, MidpointRounding.AwayFromZero);
        entity.AnnualPriceInr = dto.AnnualPriceInr.HasValue
            ? decimal.Round(dto.AnnualPriceInr.Value, 2, MidpointRounding.AwayFromZero)
            : CalculateAnnualPriceInr(entity.MonthlyPriceInr, entity.AnnualDiscountPercent);
        entity.BranchLimit = nextBranchLimit;
        entity.UserLimit = nextUserLimit;
        entity.TrialDays = nextTrialDays;
        if (dto.IsCustom.HasValue) entity.IsCustom = dto.IsCustom.Value;
        if (dto.IsActive.HasValue) entity.IsActive = dto.IsActive.Value;
        if (dto.DisplayOrder.HasValue) entity.DisplayOrder = dto.DisplayOrder.Value;
        entity.UpdatedByUserId = GetCurrentUserId();
        entity.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "subscription_plans", entity.SubscriptionPlanId, $"Updated plan {entity.PlanKey} ({entity.PlanName})");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = MapPlanResponse(entity) });
    }

    [HttpPatch("plans/{id:long}/status")]
    public async Task<IActionResult> SetPlanStatus(long id, [FromBody] SubscriptionPlanStatusDto? dto)
    {
        var entity = await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.SubscriptionPlanId == id);
        if (entity == null)
        {
            return NotFound(new { success = false, message = "Subscription plan not found." });
        }

        bool? nextActive = dto?.IsActive;
        if (!nextActive.HasValue && !string.IsNullOrWhiteSpace(dto?.Status))
        {
            string s = dto.Status.Trim();
            if (s.Equals("Active", StringComparison.OrdinalIgnoreCase)) nextActive = true;
            else if (s.Equals("Inactive", StringComparison.OrdinalIgnoreCase)) nextActive = false;
        }

        if (!nextActive.HasValue)
        {
            return BadRequest(new { success = false, message = "Valid isActive (boolean) or status ('Active'/'Inactive') is required." });
        }

        entity.IsActive = nextActive.Value;
        entity.UpdatedByUserId = GetCurrentUserId();
        entity.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "subscription_plans", entity.SubscriptionPlanId, $"Set plan {entity.PlanKey} isActive={entity.IsActive}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = MapPlanResponse(entity) });
    }

    [HttpGet("custom-pricing")]
    public async Task<IActionResult> GetCustomPricingQuotes([FromQuery] string? status = null, [FromQuery] long? organizationId = null)
    {
        var query = _context.CustomPricingQuotes
            .AsNoTracking()
            .Include(q => q.Organization)
            .Include(q => q.BasePlan)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            string trimmedStatus = status.Trim();
            query = query.Where(q => q.Status == trimmedStatus);
        }

        if (organizationId.HasValue && organizationId.Value > 0)
        {
            query = query.Where(q => q.OrganizationId == organizationId.Value);
        }

        var quotes = await query
            .OrderByDescending(q => q.CreatedAt)
            .ThenByDescending(q => q.CustomPricingQuoteId)
            .ToListAsync();

        return Ok(new { success = true, data = quotes.Select(MapQuoteResponse) });
    }

    [HttpPost("custom-pricing")]
    public async Task<IActionResult> CreateCustomPricingQuote([FromBody] CustomPricingUpsertDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Custom pricing quote payload is required." });
        }

        Organization? org = null;
        if (dto.OrganizationId.HasValue && dto.OrganizationId.Value > 0)
        {
            org = await _context.Organizations.FirstOrDefaultAsync(o => o.OrganizationId == dto.OrganizationId.Value && o.DeletedAt == null);
            if (org == null)
            {
                return BadRequest(new { success = false, message = "Referenced organizationId does not exist." });
            }
        }

        SubscriptionPlan? basePlan = null;
        if (dto.BasePlanId.HasValue && dto.BasePlanId.Value > 0)
        {
            basePlan = await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.SubscriptionPlanId == dto.BasePlanId.Value);
            if (basePlan == null)
            {
                return BadRequest(new { success = false, message = "Referenced basePlanId does not exist." });
            }
        }

        var calc = ComputeAuthoritativeCustomQuote(dto, basePlan);
        if (!calc.Valid)
        {
            return BadRequest(new { success = false, message = calc.ErrorMessage });
        }

        string initialStatus = string.IsNullOrWhiteSpace(dto.Status) ? "Draft" : dto.Status.Trim();
        if (!AllowedQuoteStatuses.Contains(initialStatus) || initialStatus.Equals("Converted", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { success = false, message = "Invalid initial quote status. Allowed: Draft, Sent, Approved, Rejected, Expired." });
        }

        DateTime now = DateTime.UtcNow;
        long? actorId = GetCurrentUserId();
        string codeSuffix = Guid.NewGuid().ToString("N").Substring(0, 6).ToUpperInvariant();
        string quoteCode = $"CPQ-{now:yyyyMMdd}-{codeSuffix}";

        var quote = new CustomPricingQuote
        {
            QuoteCode = quoteCode,
            OrganizationId = org?.OrganizationId,
            BasePlanId = basePlan?.SubscriptionPlanId,
            CustomerName = dto.CustomerName?.Trim() ?? org?.Name,
            ContactEmail = dto.ContactEmail?.Trim() ?? org?.OwnerEmail,
            BranchCount = dto.BranchCount,
            UserCount = dto.UserCount,
            BillingCycle = calc.NormalizedCycle,
            SelectedAddonsJson = JsonSerializer.Serialize(calc.Addons),
            BasePriceInr = calc.BasePrice,
            ExtraBranchesCostInr = calc.ExtraBranchesCost,
            ExtraUsersCostInr = calc.ExtraUsersCost,
            AddonsCostInr = calc.AddonsCost,
            DiscountPercent = calc.DiscountPercent,
            MonthlyPriceInr = calc.MonthlyTotal,
            AnnualPriceInr = calc.AnnualTotal,
            Status = initialStatus,
            Notes = dto.Notes?.Trim(),
            CreatedByUserId = actorId,
            ApprovedByUserId = initialStatus.Equals("Approved", StringComparison.OrdinalIgnoreCase) ? actorId : null,
            ApprovedAt = initialStatus.Equals("Approved", StringComparison.OrdinalIgnoreCase) ? now : null,
            ExpiresAt = dto.ExpiresAt ?? now.AddDays(30),
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.CustomPricingQuotes.Add(quote);
        await _context.SaveChangesAsync();
        quote.Organization = org;
        quote.BasePlan = basePlan;

        await RecordAuditAsync("CREATE", "custom_pricing_quotes", quote.CustomPricingQuoteId, $"Created quote {quote.QuoteCode} (Monthly=₹{quote.MonthlyPriceInr})");
        await _context.SaveChangesAsync();

        return StatusCode(201, new { success = true, data = MapQuoteResponse(quote) });
    }

    [HttpPut("custom-pricing/{id:long}")]
    public async Task<IActionResult> UpdateCustomPricingQuote(long id, [FromBody] CustomPricingUpsertDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Custom pricing quote payload is required." });
        }

        var quote = await _context.CustomPricingQuotes
            .Include(q => q.Organization)
            .Include(q => q.BasePlan)
            .FirstOrDefaultAsync(q => q.CustomPricingQuoteId == id);
        if (quote == null)
        {
            return NotFound(new { success = false, message = "Custom pricing quote not found." });
        }

        if (quote.Status.Equals("Converted", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Converted quotes cannot be modified." });
        }

        Organization? org = quote.Organization;
        if (dto.OrganizationId.HasValue)
        {
            if (dto.OrganizationId.Value <= 0)
            {
                org = null;
                quote.OrganizationId = null;
            }
            else
            {
                org = await _context.Organizations.FirstOrDefaultAsync(o => o.OrganizationId == dto.OrganizationId.Value && o.DeletedAt == null);
                if (org == null)
                {
                    return BadRequest(new { success = false, message = "Referenced organizationId does not exist." });
                }
                quote.OrganizationId = org.OrganizationId;
            }
        }

        SubscriptionPlan? basePlan = quote.BasePlan;
        if (dto.BasePlanId.HasValue)
        {
            if (dto.BasePlanId.Value <= 0)
            {
                basePlan = null;
                quote.BasePlanId = null;
            }
            else
            {
                basePlan = await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.SubscriptionPlanId == dto.BasePlanId.Value);
                if (basePlan == null)
                {
                    return BadRequest(new { success = false, message = "Referenced basePlanId does not exist." });
                }
                quote.BasePlanId = basePlan.SubscriptionPlanId;
            }
        }

        var calc = ComputeAuthoritativeCustomQuote(dto, basePlan);
        if (!calc.Valid)
        {
            return BadRequest(new { success = false, message = calc.ErrorMessage });
        }

        quote.Organization = org;
        quote.BasePlan = basePlan;
        if (dto.CustomerName != null) quote.CustomerName = dto.CustomerName.Trim();
        if (dto.ContactEmail != null) quote.ContactEmail = dto.ContactEmail.Trim();
        quote.BranchCount = dto.BranchCount;
        quote.UserCount = dto.UserCount;
        quote.BillingCycle = calc.NormalizedCycle;
        quote.SelectedAddonsJson = JsonSerializer.Serialize(calc.Addons);
        quote.BasePriceInr = calc.BasePrice;
        quote.ExtraBranchesCostInr = calc.ExtraBranchesCost;
        quote.ExtraUsersCostInr = calc.ExtraUsersCost;
        quote.AddonsCostInr = calc.AddonsCost;
        quote.DiscountPercent = calc.DiscountPercent;
        quote.MonthlyPriceInr = calc.MonthlyTotal;
        quote.AnnualPriceInr = calc.AnnualTotal;
        if (dto.Notes != null) quote.Notes = dto.Notes.Trim();
        if (dto.ExpiresAt.HasValue) quote.ExpiresAt = dto.ExpiresAt.Value;
        quote.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "custom_pricing_quotes", quote.CustomPricingQuoteId, $"Updated quote {quote.QuoteCode} (Monthly=₹{quote.MonthlyPriceInr})");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = MapQuoteResponse(quote) });
    }

    [HttpPatch("custom-pricing/{id:long}/status")]
    public async Task<IActionResult> SetCustomPricingQuoteStatus(long id, [FromBody] CustomPricingStatusDto? dto)
    {
        string nextStatus = (dto?.Status ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(nextStatus) || !AllowedQuoteStatuses.Contains(nextStatus))
        {
            return BadRequest(new { success = false, message = "Valid quote status is required (Draft, Sent, Approved, Converted, Rejected, Expired)." });
        }

        var quote = await _context.CustomPricingQuotes
            .Include(q => q.Organization)
            .Include(q => q.BasePlan)
            .FirstOrDefaultAsync(q => q.CustomPricingQuoteId == id);
        if (quote == null)
        {
            return NotFound(new { success = false, message = "Custom pricing quote not found." });
        }

        DateTime now = DateTime.UtcNow;
        quote.Status = AllowedQuoteStatuses.First(s => s.Equals(nextStatus, StringComparison.OrdinalIgnoreCase));
        if (!string.IsNullOrWhiteSpace(dto?.Notes))
        {
            quote.Notes = dto.Notes.Trim();
        }
        if (quote.Status == "Approved" || quote.Status == "Converted")
        {
            quote.ApprovedByUserId ??= GetCurrentUserId();
            quote.ApprovedAt ??= now;
        }
        quote.UpdatedAt = now;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "custom_pricing_quotes", quote.CustomPricingQuoteId, $"Set quote {quote.QuoteCode} status={quote.Status}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = MapQuoteResponse(quote) });
    }

    [HttpGet("subscriptions")]

    public async Task<IActionResult> GetSubscriptions()
    {
        if (UseStoredProcedures)
        {
            var spItems = await _spService!.ExecuteQueryAsync("sp_saas_GetSubscriptions", reader =>
            {
                decimal monthly = ReadDecimal(reader, "monthly_price_inr");
                string? modulesJson = HasColumn(reader, "enabled_modules_json")
                    ? ReadNullableString(reader, "enabled_modules_json")
                    : null;
                long? subPlanId = HasColumn(reader, "subscription_plan_id")
                    ? (reader.IsDBNull(reader.GetOrdinal("subscription_plan_id")) ? null : ReadInt64(reader, "subscription_plan_id"))
                    : null;
                decimal discountPct = HasColumn(reader, "annual_discount_percent") && !reader.IsDBNull(reader.GetOrdinal("annual_discount_percent"))
                    ? ReadDecimal(reader, "annual_discount_percent")
                    : 20.00m;
                decimal annual = HasColumn(reader, "annual_price_inr") && !reader.IsDBNull(reader.GetOrdinal("annual_price_inr"))
                    ? ReadDecimal(reader, "annual_price_inr")
                    : CalculateAnnualPriceInr(monthly, discountPct);
                return new
                {
                    id = ReadInt64(reader, "id"),
                    organizationId = ReadInt64(reader, "organization_id"),
                    organizationName = ReadString(reader, "organization_name"),
                    subscriptionPlanId = subPlanId,
                    planKey = ReadString(reader, "plan_key"),
                    planName = ReadString(reader, "plan_name"),
                    status = ReadString(reader, "status"),
                    trialStatus = ReadString(reader, "trial_status"),
                    expiresAt = ReadString(reader, "expires_at"),
                    branchLimit = ReadInt32(reader, "branch_limit"),
                    userLimit = ReadInt32(reader, "user_limit"),
                    monthlyPriceInr = monthly,
                    annualPriceInr = annual,
                    enabledModules = ParseStringArrayJson(modulesJson),
                    enabledModulesJson = modulesJson
                };
            });
            return Ok(new { success = true, data = spItems });
        }

        var subs = await _context.TenantSubscriptions
            .AsNoTracking()
            .Include(s => s.Organization)
            .Include(s => s.SubscriptionPlan)
            .OrderByDescending(s => s.UpdatedAt)
            .ToListAsync();

        var items = subs.Select(s => new
        {
            id = s.TenantSubscriptionId,
            organizationId = s.OrganizationId,
            organizationName = s.Organization?.Name ?? $"Org #{s.OrganizationId}",
            subscriptionPlanId = s.SubscriptionPlanId,
            planKey = s.PlanKey,
            planName = s.PlanName,
            status = s.Status,
            trialStatus = s.TrialStatus,
            expiresAt = s.CurrentPeriodEnd.ToString("yyyy-MM-dd"),
            branchLimit = s.BranchLimit,
            userLimit = s.UserLimit,
            monthlyPriceInr = s.MonthlyPriceInr,
            annualPriceInr = s.SubscriptionPlan != null && s.SubscriptionPlan.MonthlyPriceInr == s.MonthlyPriceInr
                ? s.SubscriptionPlan.AnnualPriceInr
                : CalculateAnnualPriceInr(s.MonthlyPriceInr, 20.00m),
            enabledModules = ParseStringArrayJson(s.EnabledModulesJson),
            enabledModulesJson = s.EnabledModulesJson
        });

        return Ok(new { success = true, data = items });
    }

    [HttpPut("subscriptions/{id:long}")]

    public async Task<IActionResult> UpdateSubscription(long id, [FromBody] SubscriptionUpdateDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Subscription update payload is required." });
        }

        var sub = await _context.TenantSubscriptions
            .Include(s => s.Organization)
            .FirstOrDefaultAsync(s => s.TenantSubscriptionId == id);

        if (sub == null)
        {
            return NotFound(new { success = false, message = "Subscription record not found." });
        }

        DateTime now = DateTime.UtcNow;
        bool isAnnual = string.Equals(dto.BillingCycle?.Trim(), "annual", StringComparison.OrdinalIgnoreCase);

        if (dto.CustomPricingQuoteId.HasValue && dto.CustomPricingQuoteId.Value > 0)
        {
            var quote = await _context.CustomPricingQuotes
                .Include(q => q.BasePlan)
                .FirstOrDefaultAsync(q => q.CustomPricingQuoteId == dto.CustomPricingQuoteId.Value);

            if (quote == null)
            {
                return NotFound(new { success = false, message = "Custom pricing quote not found." });
            }

            if (quote.OrganizationId.HasValue && quote.OrganizationId.Value != sub.OrganizationId)
            {
                return StatusCode(403, new { success = false, message = "Custom pricing quote belongs to a different organization." });
            }

            if (quote.Status.Equals("Rejected", StringComparison.OrdinalIgnoreCase) ||
                quote.Status.Equals("Expired", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { success = false, message = $"Cannot assign a {quote.Status} pricing quote." });
            }

            var linkedPlan = quote.BasePlan
                ?? await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.IsCustom && p.IsActive);

            sub.SubscriptionPlanId = linkedPlan?.SubscriptionPlanId;
            sub.PlanKey = linkedPlan?.PlanKey ?? "enterprise";
            sub.PlanName = !string.IsNullOrWhiteSpace(quote.CustomerName)
                ? $"Custom Plan ({quote.QuoteCode})"
                : (linkedPlan?.PlanName ?? "Custom Enterprise Plan");
            sub.BranchLimit = quote.BranchCount;
            sub.UserLimit = quote.UserCount;
            sub.MonthlyPriceInr = quote.MonthlyPriceInr;
            sub.EnabledModulesJson = quote.SelectedAddonsJson ?? linkedPlan?.EnabledModulesJson;
            sub.Status = "Active";
            sub.TrialStatus = "Converted";
            sub.CurrentPeriodStart = now;
            sub.CurrentPeriodEnd = quote.BillingCycle.Equals("annual", StringComparison.OrdinalIgnoreCase) || isAnnual
                ? now.AddYears(1)
                : now.AddMonths(1);
            sub.UpdatedAt = now;

            quote.Status = "Converted";
            quote.ApprovedByUserId ??= GetCurrentUserId();
            quote.ApprovedAt ??= now;
            quote.UpdatedAt = now;

            await _context.SaveChangesAsync();
            await RecordAuditAsync("UPDATE", "tenant_subscriptions", sub.TenantSubscriptionId, $"Converted custom quote {quote.QuoteCode} for Org={sub.OrganizationId}");
            await _context.SaveChangesAsync();

            return Ok(new
            {
                success = true,
                data = new
                {
                    id = sub.TenantSubscriptionId,
                    organizationId = sub.OrganizationId,
                    subscriptionPlanId = sub.SubscriptionPlanId,
                    planKey = sub.PlanKey,
                    planName = sub.PlanName,
                    status = sub.Status,
                    branchLimit = sub.BranchLimit,
                    userLimit = sub.UserLimit,
                    monthlyPriceInr = sub.MonthlyPriceInr,
                    annualPriceInr = quote.AnnualPriceInr,
                    enabledModules = ParseStringArrayJson(sub.EnabledModulesJson),
                    enabledModulesJson = sub.EnabledModulesJson
                }
            });
        }

        string planId = (dto.PlanId ?? string.Empty).Trim();
        SubscriptionPlan? plan = null;
        if (dto.SubscriptionPlanId.HasValue && dto.SubscriptionPlanId.Value > 0)
        {
            plan = await _context.SubscriptionPlans
                .FirstOrDefaultAsync(p => p.SubscriptionPlanId == dto.SubscriptionPlanId.Value);
        }
        else if (!string.IsNullOrWhiteSpace(planId))
        {
            plan = await _context.SubscriptionPlans
                .FirstOrDefaultAsync(p => p.PlanKey == planId.ToLowerInvariant());
        }

        if (plan == null || !plan.IsActive)
        {
            return BadRequest(new { success = false, message = "Invalid or inactive subscription planId." });
        }

        sub.SubscriptionPlanId = plan.SubscriptionPlanId;
        sub.PlanKey = plan.PlanKey;
        sub.PlanName = plan.PlanName;
        sub.BranchLimit = plan.BranchLimit;
        sub.UserLimit = plan.UserLimit;
        sub.EnabledModulesJson = plan.EnabledModulesJson;
        sub.MonthlyPriceInr = plan.MonthlyPriceInr;
        sub.Status = "Active";
        sub.TrialStatus = "Converted";
        sub.CurrentPeriodStart = now;
        sub.CurrentPeriodEnd = isAnnual ? now.AddYears(1) : now.AddMonths(1);
        sub.UpdatedAt = now;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "tenant_subscriptions", sub.TenantSubscriptionId, $"Updated plan to {plan.PlanName} for Org={sub.OrganizationId}");
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                id = sub.TenantSubscriptionId,
                organizationId = sub.OrganizationId,
                subscriptionPlanId = sub.SubscriptionPlanId,
                planKey = sub.PlanKey,
                planName = sub.PlanName,
                status = sub.Status,
                branchLimit = sub.BranchLimit,
                userLimit = sub.UserLimit,
                monthlyPriceInr = sub.MonthlyPriceInr,
                annualPriceInr = plan.AnnualPriceInr,
                enabledModules = ParseStringArrayJson(sub.EnabledModulesJson),
                enabledModulesJson = sub.EnabledModulesJson
            }
        });
    }

    // ============================================================
    // 7. SAAS BILLING INVOICES
    // ============================================================

    [HttpGet("billing/invoices")]

    public async Task<IActionResult> GetBillingInvoices([FromQuery] string? status)
    {
        if (UseStoredProcedures)
        {
            decimal totalBilled = 0m;
            int paidCount = 0, pendingCount = 0, overdueCount = 0;
            var spItems = new List<object>();

            await _spService!.ExecuteQueryMultipleAsync(
                "sp_saas_GetBillingInvoices",
                new Dictionary<string, object?> { ["status"] = status },
                reader =>
                {
                    if (reader.Read())
                    {
                        totalBilled = ReadDecimal(reader, "total_billed");
                        paidCount = ReadInt32(reader, "paid_count");
                        pendingCount = ReadInt32(reader, "pending_count");
                        overdueCount = ReadInt32(reader, "overdue_count");
                    }
                },
                reader =>
                {
                    while (reader.Read())
                    {
                        spItems.Add(new
                        {
                            id = ReadInt64(reader, "id"),
                            invoiceNumber = ReadString(reader, "invoice_number"),
                            organizationId = ReadInt64(reader, "organization_id"),
                            organizationName = ReadString(reader, "organization_name"),
                            planName = ReadString(reader, "plan_name"),
                            amount = ReadDecimal(reader, "amount"),
                            dueDate = ReadString(reader, "due_date"),
                            status = ReadString(reader, "status"),
                            paymentReference = ReadNullableString(reader, "payment_reference")
                        });
                    }
                });

            return Ok(new
            {
                success = true,
                data = new
                {
                    summary = new { totalBilled, paidCount, pendingCount, overdueCount },
                    items = spItems
                }
            });
        }

        var all = await _context.SaasBillingInvoices
            .AsNoTracking()
            .Include(i => i.Organization)
            .OrderByDescending(i => i.DueDate)
            .ToListAsync();

        var filtered = all.AsEnumerable();
        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "all", StringComparison.OrdinalIgnoreCase))
        {
            filtered = filtered.Where(i => string.Equals(i.Status, status.Trim(), StringComparison.OrdinalIgnoreCase));
        }

        var items = filtered.Select(i => new
        {
            id = i.SaasBillingInvoiceId,
            invoiceNumber = i.InvoiceNumber,
            organizationId = i.OrganizationId,
            organizationName = i.Organization?.Name ?? $"Org #{i.OrganizationId}",
            planName = i.PlanName,
            amount = i.Amount,
            dueDate = i.DueDate.ToString("yyyy-MM-dd"),
            status = i.Status,
            paymentReference = i.PaymentReference
        }).ToList();

        return Ok(new
        {
            success = true,
            data = new
            {
                summary = new
                {
                    totalBilled = all.Sum(i => i.Amount),
                    paidCount = all.Count(i => string.Equals(i.Status, "Paid", StringComparison.OrdinalIgnoreCase)),
                    pendingCount = all.Count(i => string.Equals(i.Status, "Pending", StringComparison.OrdinalIgnoreCase)),
                    overdueCount = all.Count(i => string.Equals(i.Status, "Overdue", StringComparison.OrdinalIgnoreCase))
                },
                items
            }
        });
    }

    // ============================================================
    // 8. SUPPORT TICKETS
    // ============================================================

    [HttpGet("support-tickets")]

    public async Task<IActionResult> GetSupportTickets([FromQuery] string? priority)
    {
        if (UseStoredProcedures)
        {
            var ticketRows = new List<(long Id, string TicketNumber, string Subject, long OrganizationId, string OrganizationName, string Priority, string Status, string? Description)>();
            var notesByTicket = new Dictionary<long, List<object>>();

            await _spService!.ExecuteQueryMultipleAsync(
                "sp_saas_GetSupportTickets",
                new Dictionary<string, object?> { ["priority"] = priority },
                reader =>
                {
                    while (reader.Read())
                    {
                        ticketRows.Add((
                            ReadInt64(reader, "id"),
                            ReadString(reader, "ticket_number"),
                            ReadString(reader, "subject"),
                            ReadInt64(reader, "organization_id"),
                            ReadString(reader, "organization_name"),
                            ReadString(reader, "priority"),
                            ReadString(reader, "status"),
                            ReadNullableString(reader, "description")
                        ));
                    }
                },
                reader =>
                {
                    while (reader.Read())
                    {
                        long ticketId = ReadInt64(reader, "support_ticket_id");
                        if (!notesByTicket.TryGetValue(ticketId, out var list))
                        {
                            list = new List<object>();
                            notesByTicket[ticketId] = list;
                        }
                        list.Add(new
                        {
                            id = ReadInt64(reader, "id"),
                            note = ReadString(reader, "note"),
                            authorUserId = ReadNullableInt64(reader, "author_user_id"),
                            createdAt = ReadDateTime(reader, "created_at")
                        });
                    }
                });

            var spItems = ticketRows.Select(t => new
            {
                id = t.Id,
                ticketNumber = t.TicketNumber,
                subject = t.Subject,
                organizationId = t.OrganizationId,
                organizationName = t.OrganizationName,
                priority = t.Priority,
                status = t.Status,
                description = t.Description,
                notes = notesByTicket.TryGetValue(t.Id, out var ticketNotes) ? ticketNotes : new List<object>()
            });

            return Ok(new { success = true, data = spItems });
        }

        var query = _context.SupportTickets
            .AsNoTracking()
            .Include(t => t.Organization)
            .Include(t => t.Notes)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(priority) && !string.Equals(priority, "all", StringComparison.OrdinalIgnoreCase))
        {
            string p = priority.Trim();
            query = query.Where(t => t.Priority == p);
        }

        var tickets = await query.OrderByDescending(t => t.CreatedAt).ToListAsync();
        var items = tickets.Select(t => new
        {
            id = t.SupportTicketId,
            ticketNumber = t.TicketNumber,
            subject = t.Subject,
            organizationId = t.OrganizationId,
            organizationName = t.Organization?.Name ?? $"Org #{t.OrganizationId}",
            priority = t.Priority,
            status = t.Status,
            description = t.Description,
            notes = t.Notes.OrderByDescending(n => n.CreatedAt).Select(n => new
            {
                id = n.SupportTicketNoteId,
                note = n.Note,
                authorUserId = n.AuthorUserId,
                createdAt = n.CreatedAt
            })
        });

        return Ok(new { success = true, data = items });
    }

    [HttpPost("support-tickets/{id:long}/notes")]

    public async Task<IActionResult> AddTicketNote(long id, [FromBody] SupportNoteDto? dto)
    {
        string noteText = (dto?.Note ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(noteText))
        {
            return BadRequest(new { success = false, message = "Note content is required." });
        }

        var ticket = await _context.SupportTickets.FirstOrDefaultAsync(t => t.SupportTicketId == id);
        if (ticket == null)
        {
            return NotFound(new { success = false, message = "Support ticket not found." });
        }

        DateTime now = DateTime.UtcNow;
        var note = new SupportTicketNote
        {
            SupportTicketId = ticket.SupportTicketId,
            AuthorUserId = GetCurrentUserId(),
            Note = noteText,
            CreatedAt = now
        };
        _context.SupportTicketNotes.Add(note);
        ticket.UpdatedAt = now;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("CREATE", "support_ticket_notes", ticket.SupportTicketId, $"Added internal note to {ticket.TicketNumber}");
        await _context.SaveChangesAsync();

        return StatusCode(201, new
        {
            success = true,
            data = new
            {
                id = note.SupportTicketNoteId,
                ticketId = ticket.SupportTicketId,
                note = note.Note,
                createdAt = note.CreatedAt
            }
        });
    }

    // ============================================================
    // 9. PLATFORM SETTINGS
    // ============================================================

    [HttpGet("settings")]

    public async Task<IActionResult> GetPlatformSettings()
    {
        if (UseStoredProcedures)
        {
            string platformName = "PIRNAV";
            bool requireManualApproval = true;
            string defaultCurrency = "INR";
            decimal defaultTaxRate = 5.00m;
            bool notifyOnRegistration = true;
            string? settingsJson = null;

            var spRows = await _spService!.ExecuteQueryAsync("sp_saas_GetPlatformSettings", reader => new
            {
                PlatformName = ReadString(reader, "platform_name", "PIRNAV"),
                RequireManualApproval = ReadBool(reader, "require_manual_approval", true),
                DefaultCurrency = ReadString(reader, "default_currency", "INR"),
                DefaultTaxRate = ReadDecimal(reader, "default_tax_rate", 5.00m),
                NotifyOnRegistration = ReadBool(reader, "notify_on_registration", true),
                SettingsJson = ReadNullableString(reader, "settings_json")
            });

            if (spRows.Count > 0)
            {
                platformName = spRows[0].PlatformName;
                requireManualApproval = spRows[0].RequireManualApproval;
                defaultCurrency = spRows[0].DefaultCurrency;
                defaultTaxRate = spRows[0].DefaultTaxRate;
                notifyOnRegistration = spRows[0].NotifyOnRegistration;
                settingsJson = spRows[0].SettingsJson;
            }

            bool spMaintEnabled = false;
            string spMaintText = string.Empty;
            bool spMultiBranch = true;
            bool spSelfQr = true;

            if (!string.IsNullOrWhiteSpace(settingsJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(settingsJson);
                    if (doc.RootElement.TryGetProperty("maintenanceBannerEnabled", out var p1)) spMaintEnabled = p1.GetBoolean();
                    if (doc.RootElement.TryGetProperty("maintenanceBannerText", out var p2)) spMaintText = p2.GetString() ?? string.Empty;
                    if (doc.RootElement.TryGetProperty("enableMultiBranchOnboarding", out var p3)) spMultiBranch = p3.GetBoolean();
                    if (doc.RootElement.TryGetProperty("enableSelfServiceQr", out var p4)) spSelfQr = p4.GetBoolean();
                }
                catch { }
            }

            return Ok(new
            {
                success = true,
                data = new
                {
                    platformName,
                    requireManualApproval,
                    defaultCurrency,
                    defaultTaxRate,
                    notifyOnRegistration,
                    maintenanceBannerEnabled = spMaintEnabled,
                    maintenanceBannerText = spMaintText,
                    enableMultiBranchOnboarding = spMultiBranch,
                    enableSelfServiceQr = spSelfQr
                }
            });
        }

        var setting = await _context.PlatformSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.SettingKey == "default");

        bool maintenanceBannerEnabled = false;
        string maintenanceBannerText = string.Empty;
        bool enableMultiBranchOnboarding = true;
        bool enableSelfServiceQr = true;

        if (!string.IsNullOrWhiteSpace(setting?.SettingsJson))
        {
            try
            {
                using var doc = JsonDocument.Parse(setting.SettingsJson);
                if (doc.RootElement.TryGetProperty("maintenanceBannerEnabled", out var p1)) maintenanceBannerEnabled = p1.GetBoolean();
                if (doc.RootElement.TryGetProperty("maintenanceBannerText", out var p2)) maintenanceBannerText = p2.GetString() ?? string.Empty;
                if (doc.RootElement.TryGetProperty("enableMultiBranchOnboarding", out var p3)) enableMultiBranchOnboarding = p3.GetBoolean();
                if (doc.RootElement.TryGetProperty("enableSelfServiceQr", out var p4)) enableSelfServiceQr = p4.GetBoolean();
            }
            catch { }
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                platformName = setting?.PlatformName ?? "PIRNAV",
                requireManualApproval = setting?.RequireManualApproval ?? true,
                defaultCurrency = setting?.DefaultCurrency ?? "INR",
                defaultTaxRate = setting?.DefaultTaxRate ?? 5.00m,
                notifyOnRegistration = setting?.NotifyOnRegistration ?? true,
                maintenanceBannerEnabled,
                maintenanceBannerText,
                enableMultiBranchOnboarding,
                enableSelfServiceQr
            }
        });
    }

    [HttpPut("settings")]
    [HttpPost("settings")]

    public async Task<IActionResult> SavePlatformSettings([FromBody] PlatformSettingsDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Settings payload is required." });
        }

        if (UseStoredProcedures)
        {
            decimal spTaxRate = dto.GetResolvedTaxRate();
            string spPlatformName = string.IsNullOrWhiteSpace(dto.PlatformName) ? "PIRNAV" : dto.PlatformName.Trim();
            string spCurrency = string.IsNullOrWhiteSpace(dto.DefaultCurrency) ? "INR" : dto.DefaultCurrency.Trim().ToUpperInvariant();
            string spSettingsJson = JsonSerializer.Serialize(new
            {
                maintenanceBannerEnabled = dto.MaintenanceBannerEnabled,
                maintenanceBannerText = (dto.MaintenanceBannerText ?? string.Empty).Trim(),
                enableMultiBranchOnboarding = dto.EnableMultiBranchOnboarding,
                enableSelfServiceQr = dto.EnableSelfServiceQr
            });

            await _spService!.ExecuteNonQueryAsync("sp_saas_SavePlatformSettings", new Dictionary<string, object?>
            {
                ["platform_name"] = spPlatformName,
                ["require_manual_approval"] = dto.RequireManualApproval ? 1 : 0,
                ["default_currency"] = spCurrency,
                ["default_tax_rate"] = spTaxRate,
                ["notify_on_registration"] = dto.NotifyOnRegistration ? 1 : 0,
                ["settings_json"] = spSettingsJson,
                ["actor_user_id"] = GetCurrentUserId()
            });

            return Ok(new
            {
                success = true,
                message = "Platform settings saved.",
                data = new
                {
                    platformName = spPlatformName,
                    requireManualApproval = dto.RequireManualApproval,
                    defaultCurrency = spCurrency,
                    defaultTaxRate = spTaxRate,
                    notifyOnRegistration = dto.NotifyOnRegistration,
                    maintenanceBannerEnabled = dto.MaintenanceBannerEnabled,
                    maintenanceBannerText = (dto.MaintenanceBannerText ?? string.Empty).Trim(),
                    enableMultiBranchOnboarding = dto.EnableMultiBranchOnboarding,
                    enableSelfServiceQr = dto.EnableSelfServiceQr
                }
            });
        }

        DateTime now = DateTime.UtcNow;
        var setting = await _context.PlatformSettings.FirstOrDefaultAsync(s => s.SettingKey == "default");
        if (setting == null)
        {
            setting = new PlatformSetting { SettingKey = "default", CreatedAt = now };
            _context.PlatformSettings.Add(setting);
        }

        decimal taxRate = dto.GetResolvedTaxRate();
        setting.PlatformName = string.IsNullOrWhiteSpace(dto.PlatformName) ? "PIRNAV" : dto.PlatformName.Trim();
        setting.RequireManualApproval = dto.RequireManualApproval;
        setting.DefaultCurrency = string.IsNullOrWhiteSpace(dto.DefaultCurrency) ? "INR" : dto.DefaultCurrency.Trim().ToUpperInvariant();
        setting.DefaultTaxRate = taxRate;
        setting.NotifyOnRegistration = dto.NotifyOnRegistration;
        setting.SettingsJson = JsonSerializer.Serialize(new
        {
            maintenanceBannerEnabled = dto.MaintenanceBannerEnabled,
            maintenanceBannerText = (dto.MaintenanceBannerText ?? string.Empty).Trim(),
            enableMultiBranchOnboarding = dto.EnableMultiBranchOnboarding,
            enableSelfServiceQr = dto.EnableSelfServiceQr
        });
        setting.UpdatedByUserId = GetCurrentUserId();
        setting.UpdatedAt = now;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "platform_settings", setting.PlatformSettingId, "Updated platform settings");
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Platform settings saved.",
            data = new
            {
                platformName = setting.PlatformName,
                requireManualApproval = setting.RequireManualApproval,
                defaultCurrency = setting.DefaultCurrency,
                defaultTaxRate = setting.DefaultTaxRate,
                notifyOnRegistration = setting.NotifyOnRegistration,
                maintenanceBannerEnabled = dto.MaintenanceBannerEnabled,
                maintenanceBannerText = (dto.MaintenanceBannerText ?? string.Empty).Trim(),
                enableMultiBranchOnboarding = dto.EnableMultiBranchOnboarding,
                enableSelfServiceQr = dto.EnableSelfServiceQr
            }
        });
    }

    // ============================================================
    // 10. DEMO REQUESTS
    // ============================================================

    [HttpGet("demo-requests")]
    public async Task<IActionResult> GetDemoRequests([FromQuery] string? status)
    {
        if (UseStoredProcedures)
        {
            var spItems = await _spService!.ExecuteQueryAsync("sp_saas_GetDemoRequests", reader => new
            {
                id = ReadInt64(reader, "id"),
                name = ReadString(reader, "name"),
                restaurantOrOrg = ReadString(reader, "restaurant_or_org"),
                email = ReadString(reader, "email"),
                phone = ReadString(reader, "phone"),
                branchCount = ReadInt32(reader, "branch_count", 1),
                message = ReadNullableString(reader, "message"),
                status = ReadString(reader, "status", "New"),
                createdAt = ReadDateTime(reader, "created_at"),
                updatedAt = ReadDateTime(reader, "updated_at")
            }, new Dictionary<string, object?> { ["status"] = status });

            return Ok(new { success = true, data = spItems });
        }

        var query = _context.DemoRequests.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "all", StringComparison.OrdinalIgnoreCase))
        {
            string normalized = status.Trim();
            query = query.Where(d => d.Status == normalized);
        }

        var items = await query
            .OrderByDescending(d => d.CreatedAt)
            .Select(d => new
            {
                id = d.DemoRequestId,
                name = d.Name,
                restaurantOrOrg = d.RestaurantOrOrg,
                email = d.Email,
                phone = d.Phone,
                branchCount = d.BranchCount,
                message = d.Message,
                status = d.Status,
                createdAt = d.CreatedAt,
                updatedAt = d.UpdatedAt
            })
            .ToListAsync();

        return Ok(new { success = true, data = items });
    }

    [HttpPatch("demo-requests/{id:long}/status")]
    public async Task<IActionResult> UpdateDemoRequestStatus(long id, [FromBody] DemoRequestStatusDto? dto)
    {
        string nextStatus = (dto?.Status ?? string.Empty).Trim();
        if (nextStatus is not ("New" or "Contacted" or "Scheduled" or "Closed"))
        {
            return BadRequest(new { success = false, message = "Status must be New, Contacted, Scheduled, or Closed." });
        }

        var entity = await _context.DemoRequests.FirstOrDefaultAsync(d => d.DemoRequestId == id);
        if (entity == null)
        {
            return NotFound(new { success = false, message = "Demo request not found." });
        }

        entity.Status = nextStatus;
        entity.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "demo_requests", entity.DemoRequestId, $"Marked demo request {entity.RestaurantOrOrg} as {nextStatus}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = entity.DemoRequestId, status = entity.Status } });
    }

    // ============================================================
    // 11. PLATFORM SYSTEM HEALTH & TELEMETRY
    // ============================================================

    [HttpGet("system-health")]
    public async Task<IActionResult> GetSystemHealth()
    {
        var sw = Stopwatch.StartNew();
        bool dbConnected = false;
        string dbProvider = UseStoredProcedures ? "MySQL" : "InMemory";
        string dbName = UseStoredProcedures ? "hoteldb" : "InMemoryTestDb";
        string dbVersion = "";
        int tableCount = 0;
        int storedProcedureCount = 0;
        int activeUsers = 0;
        int totalTenants = 0;
        int totalRestaurants = 0;
        int activeBranches = 0;
        int subscriptionRecords = 0;
        int billingInvoiceRecords = 0;
        int registrationRecords = 0;
        int auditLogs24h = 0;
        string? dbError = null;

        try
        {
            if (UseStoredProcedures)
            {
                var rows = await _spService!.ExecuteQueryAsync("sp_saas_GetSystemHealth", reader => new
                {
                    DatabaseName = ReadString(reader, "database_name", "hoteldb"),
                    MysqlVersion = ReadString(reader, "mysql_version"),
                    TableCount = ReadInt32(reader, "table_count"),
                    StoredProcedureCount = ReadInt32(reader, "stored_procedure_count"),
                    ActiveUsers = ReadInt32(reader, "active_users"),
                    TotalTenants = ReadInt32(reader, "total_tenants"),
                    TotalRestaurants = ReadInt32(reader, "total_restaurants"),
                    ActiveBranches = ReadInt32(reader, "active_branches"),
                    SubscriptionRecords = ReadInt32(reader, "subscription_records"),
                    BillingInvoiceRecords = ReadInt32(reader, "billing_invoice_records"),
                    RegistrationRecords = ReadInt32(reader, "registration_records"),
                    AuditLogs24h = ReadInt32(reader, "audit_logs_24h"),
                });

                if (rows.Count > 0)
                {
                    var row = rows[0];
                    dbConnected = true;
                    dbName = row.DatabaseName;
                    dbVersion = row.MysqlVersion;
                    tableCount = row.TableCount;
                    storedProcedureCount = row.StoredProcedureCount;
                    activeUsers = row.ActiveUsers;
                    totalTenants = row.TotalTenants;
                    totalRestaurants = row.TotalRestaurants;
                    activeBranches = row.ActiveBranches;
                    subscriptionRecords = row.SubscriptionRecords;
                    billingInvoiceRecords = row.BillingInvoiceRecords;
                    registrationRecords = row.RegistrationRecords;
                    auditLogs24h = row.AuditLogs24h;
                }
            }
            else
            {
                dbConnected = true;
                activeUsers = await _context.Users.CountAsync(u => u.DeletedAt == null && u.IsActive);
                totalTenants = await _context.Organizations.CountAsync(o => o.DeletedAt == null);
                totalRestaurants = await _context.Restaurants.CountAsync(r => r.DeletedAt == null);
                activeBranches = await _context.Branches.CountAsync(b => b.DeletedAt == null && b.IsActive);
                subscriptionRecords = await _context.TenantSubscriptions.CountAsync();
                billingInvoiceRecords = await _context.SaasBillingInvoices.CountAsync();
                registrationRecords = await _context.RestaurantRegistrations.CountAsync();
            }
        }
        catch (Exception ex)
        {
            dbConnected = false;
            dbError = ex.Message;
        }
        sw.Stop();

        string? smtpHost = Environment.GetEnvironmentVariable("SMTP_HOST") ?? _configuration?["SmtpSettings:Host"];
        string? smtpUser = Environment.GetEnvironmentVariable("SMTP_USERNAME") ?? _configuration?["SmtpSettings:Username"];
        bool smtpConfigured = !string.IsNullOrWhiteSpace(smtpHost) && !string.IsNullOrWhiteSpace(smtpUser);
        bool jwtConfigured = !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("JWT_SECRET_KEY") ?? _configuration?["Jwt:Key"]);

        var services = new object[]
        {
            new {
                key = "auth",
                name = "Authentication Service",
                status = dbConnected && jwtConfigured ? "Operational" : "Degraded",
                monitored = true,
                detail = dbConnected && jwtConfigured ? $"{activeUsers} active accounts; JWT & RBAC active." : "JWT or database dependency degraded."
            },
            new {
                key = "tenants",
                name = "Tenant Management",
                status = dbConnected ? "Operational" : "Unavailable",
                monitored = true,
                detail = dbConnected ? $"{totalTenants} organization(s) accessible via sp_saas_GetTenants." : "Database unavailable."
            },
            new {
                key = "restaurants",
                name = "Restaurant Management",
                status = dbConnected ? "Operational" : "Unavailable",
                monitored = true,
                detail = dbConnected ? $"{totalRestaurants} restaurant brand(s) active." : "Database unavailable."
            },
            new {
                key = "branches",
                name = "Branch Management",
                status = dbConnected ? "Operational" : "Unavailable",
                monitored = true,
                detail = dbConnected ? $"{activeBranches} active branch(es) ready." : "Database unavailable."
            },
            new {
                key = "subscriptions",
                name = "Subscriptions",
                status = dbConnected ? "Operational" : "Unavailable",
                monitored = true,
                detail = dbConnected ? $"{subscriptionRecords} tenant subscription record(s)." : "Database unavailable."
            },
            new {
                key = "billing",
                name = "SaaS Billing",
                status = dbConnected ? "Operational" : "Unavailable",
                monitored = true,
                detail = dbConnected ? $"{billingInvoiceRecords} SaaS billing invoice(s) tracked." : "Database unavailable."
            },
            new {
                key = "registrations",
                name = "Registration Onboarding",
                status = dbConnected ? "Operational" : "Unavailable",
                monitored = true,
                detail = dbConnected ? $"{registrationRecords} registration record(s) in queue/archive." : "Database unavailable."
            },
            new {
                key = "notifications",
                name = "Notification Services",
                status = smtpConfigured ? "Operational" : "Degraded",
                monitored = true,
                detail = smtpConfigured ? $"SMTP configured ({smtpHost})." : "SMTP credentials not configured."
            },
            new {
                key = "backgroundJobs",
                name = "Background Jobs",
                status = "Operational",
                monitored = true,
                detail = _realtimeSync != null ? "SignalR PosHub & SSE real-time dispatch active." : "In-process API runtime active."
            }
        };

        var proc = Process.GetCurrentProcess();
        DateTime startedAtUtc = proc.StartTime.ToUniversalTime();
        double uptimeSeconds = Math.Max(0, Math.Round((DateTime.UtcNow - startedAtUtc).TotalSeconds, 0));
        double workingSetMb = Math.Round(proc.WorkingSet64 / (1024d * 1024d), 2);
        double gcHeapMb = Math.Round(GC.GetTotalMemory(false) / (1024d * 1024d), 2);

        return Ok(new
        {
            success = true,
            data = new
            {
                overallStatus = dbConnected ? "Operational" : "Degraded",
                apiVersion = "v1",
                environment = _hostEnvironment?.EnvironmentName ?? "Production",
                checkedAtUtc = DateTime.UtcNow,
                database = new
                {
                    connected = dbConnected,
                    provider = dbProvider,
                    databaseName = dbName,
                    serverVersion = dbVersion,
                    latencyMs = sw.ElapsedMilliseconds,
                    tableCount,
                    storedProcedureCount,
                    error = dbError
                },
                services,
                telemetry = new
                {
                    uptimeSeconds,
                    startedAtUtc,
                    workingSetMb,
                    gcHeapMb,
                    threadCount = proc.Threads.Count,
                    dotnetVersion = RuntimeInformation.FrameworkDescription,
                    recentAuditLogCount24h = auditLogs24h,
                    cpuUsagePercent = (double?)null,
                    errorRatePercent = (double?)null
                },
                capabilities = new
                {
                    supported = new[]
                    {
                        "overallStatus",
                        "database.connected",
                        "database.latencyMs",
                        "database.tableCount",
                        "database.storedProcedureCount",
                        "services",
                        "telemetry.uptimeSeconds",
                        "telemetry.workingSetMb",
                        "telemetry.gcHeapMb",
                        "telemetry.threadCount",
                        "telemetry.recentAuditLogCount24h"
                    },
                    unsupported = new[]
                    {
                        "telemetry.cpuUsagePercent",
                        "telemetry.errorRatePercent",
                        "continuousBackgroundPolling"
                    }
                }
            }
        });
    }

    // ============================================================
    // 12. MULTI-BRAND MANAGEMENT
    // ============================================================

    private static (bool Ok, string? ErrorMessage, string? BrandName, string? BrandKey, string? Description, string? LogoUrl, string? ContactEmail, string? ContactPhone, string? Status)
        ValidateAndNormalizeBrandInput(BrandUpsertDto dto, bool isCreate)
    {
        string? brandName = dto.BrandName?.Trim();
        if (isCreate)
        {
            if (string.IsNullOrWhiteSpace(brandName) || brandName.Length < 2 || brandName.Length > 160)
            {
                return (false, "brandName is required (2-160 characters).", null, null, null, null, null, null, null);
            }
        }
        else if (dto.BrandName != null)
        {
            if (string.IsNullOrWhiteSpace(brandName) || brandName.Length < 2 || brandName.Length > 160)
            {
                return (false, "brandName must be 2-160 characters.", null, null, null, null, null, null, null);
            }
        }

        string? rawKey = dto.BrandKey ?? dto.Slug;
        string? brandKey = rawKey?.Trim().ToLowerInvariant();
        if (isCreate)
        {
            if (string.IsNullOrWhiteSpace(brandKey) || !Regex.IsMatch(brandKey, @"^[a-z0-9][a-z0-9-]{1,78}$"))
            {
                return (false, "brandKey is required and must be 2-79 lowercase alphanumeric or hyphen characters.", null, null, null, null, null, null, null);
            }
        }
        else if (rawKey != null)
        {
            if (string.IsNullOrWhiteSpace(brandKey) || !Regex.IsMatch(brandKey, @"^[a-z0-9][a-z0-9-]{1,78}$"))
            {
                return (false, "brandKey must be 2-79 lowercase alphanumeric or hyphen characters.", null, null, null, null, null, null, null);
            }
        }

        string? description = dto.Description?.Trim();
        if (description != null && description.Length > 500)
        {
            return (false, "description cannot exceed 500 characters.", null, null, null, null, null, null, null);
        }

        string? logoUrl = dto.LogoUrl?.Trim();
        if (!string.IsNullOrEmpty(logoUrl))
        {
            if (logoUrl.Length > 1000)
            {
                return (false, "logoUrl cannot exceed 1000 characters.", null, null, null, null, null, null, null);
            }
            bool isSafeRelative = logoUrl.StartsWith("/", StringComparison.Ordinal) && !logoUrl.StartsWith("//", StringComparison.Ordinal);
            bool isSafeHttp = Uri.TryCreate(logoUrl, UriKind.Absolute, out Uri? parsedUri) &&
                              (string.Equals(parsedUri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(parsedUri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase));
            if ((!isSafeRelative && !isSafeHttp) || logoUrl.Any(char.IsWhiteSpace))
            {
                return (false, "logoUrl must be a valid http(s) URL or relative path starting with '/'.", null, null, null, null, null, null, null);
            }
        }

        string? contactEmail = dto.ContactEmail?.Trim().ToLowerInvariant();
        if (!string.IsNullOrEmpty(contactEmail))
        {
            if (contactEmail.Length > 150)
            {
                return (false, "contactEmail cannot exceed 150 characters.", null, null, null, null, null, null, null);
            }
            try
            {
                var addr = new System.Net.Mail.MailAddress(contactEmail);
                if (!string.Equals(addr.Address, contactEmail, StringComparison.OrdinalIgnoreCase) || !contactEmail.Contains('.'))
                {
                    return (false, "contactEmail must be a valid email address.", null, null, null, null, null, null, null);
                }
            }
            catch
            {
                return (false, "contactEmail must be a valid email address.", null, null, null, null, null, null, null);
            }
        }

        string? contactPhone = dto.ContactPhone?.Trim();
        if (!string.IsNullOrEmpty(contactPhone))
        {
            if (contactPhone.Length > 25 || !Regex.IsMatch(contactPhone, @"^[+0-9()\-\s]{7,25}$"))
            {
                return (false, "contactPhone must be 7-25 valid phone characters.", null, null, null, null, null, null, null);
            }
        }

        string? status = null;
        if (!string.IsNullOrWhiteSpace(dto.Status))
        {
            string trimmedStatus = dto.Status.Trim();
            if (string.Equals(trimmedStatus, "Active", StringComparison.OrdinalIgnoreCase))
            {
                status = "Active";
            }
            else if (string.Equals(trimmedStatus, "Inactive", StringComparison.OrdinalIgnoreCase))
            {
                status = "Inactive";
            }
            else
            {
                return (false, "status must be 'Active' or 'Inactive'.", null, null, null, null, null, null, null);
            }
        }
        else if (isCreate)
        {
            status = "Active";
        }

        return (true, null, brandName, brandKey, description, logoUrl, contactEmail, contactPhone, status);
    }

    private async Task<(bool Ok, string? ErrorMessage, long? PrimaryOrganizationId, List<long> OrganizationIds, List<Restaurant> Restaurants)>
        ResolveAndValidateBrandAssociationsAsync(
            BrandUpsertDto dto,
            Brand? existingBrand = null)
    {
        bool orgSelectionProvided = dto.OrganizationId.HasValue || dto.OrganizationIds != null;
        bool restSelectionProvided = dto.RestaurantId.HasValue || dto.RestaurantIds != null;

        if (dto.OrganizationId.HasValue && dto.OrganizationId.Value <= 0)
        {
            return (false, "organizationId must be a positive integer.", null, new List<long>(), new List<Restaurant>());
        }
        if (dto.OrganizationIds != null && dto.OrganizationIds.Any(id => id <= 0))
        {
            return (false, "All organizationIds must be positive integers.", null, new List<long>(), new List<Restaurant>());
        }
        if (dto.RestaurantId.HasValue && dto.RestaurantId.Value <= 0)
        {
            return (false, "restaurantId must be a positive integer.", null, new List<long>(), new List<Restaurant>());
        }
        if (dto.RestaurantIds != null && dto.RestaurantIds.Any(id => id <= 0))
        {
            return (false, "All restaurantIds must be positive integers.", null, new List<long>(), new List<Restaurant>());
        }

        var requestedOrgIds = new List<long>();
        if (orgSelectionProvided)
        {
            if (dto.OrganizationId.HasValue) requestedOrgIds.Add(dto.OrganizationId.Value);
            if (dto.OrganizationIds != null) requestedOrgIds.AddRange(dto.OrganizationIds);
        }
        else if (existingBrand != null)
        {
            requestedOrgIds.AddRange(existingBrand.BrandTenants.Select(bt => bt.OrganizationId));
            if (requestedOrgIds.Count == 0 && existingBrand.OrganizationId.HasValue)
            {
                requestedOrgIds.Add(existingBrand.OrganizationId.Value);
            }
        }
        requestedOrgIds = requestedOrgIds.Distinct().ToList();

        var requestedRestIds = new List<long>();
        if (restSelectionProvided)
        {
            if (dto.RestaurantId.HasValue) requestedRestIds.Add(dto.RestaurantId.Value);
            if (dto.RestaurantIds != null) requestedRestIds.AddRange(dto.RestaurantIds);
        }
        else if (existingBrand != null)
        {
            requestedRestIds.AddRange(existingBrand.BrandRestaurants.Select(br => br.RestaurantId));
        }
        requestedRestIds = requestedRestIds.Distinct().ToList();

        if (requestedOrgIds.Count > 0)
        {
            var validOrgIds = await _context.Organizations
                .AsNoTracking()
                .Where(o => o.DeletedAt == null && requestedOrgIds.Contains(o.OrganizationId))
                .Select(o => o.OrganizationId)
                .ToListAsync();

            var missingOrgs = requestedOrgIds.Except(validOrgIds).ToList();
            if (missingOrgs.Count > 0)
            {
                return (false, "One or more associated tenant/organization IDs were not found.", null, new List<long>(), new List<Restaurant>());
            }
        }

        var matchedRestaurants = new List<Restaurant>();
        if (requestedRestIds.Count > 0)
        {
            matchedRestaurants = await _context.Restaurants
                .AsNoTracking()
                .Include(r => r.Organization)
                .Where(r => r.DeletedAt == null && r.Organization != null && r.Organization.DeletedAt == null && requestedRestIds.Contains(r.RestaurantId))
                .ToListAsync();

            var foundRestIds = matchedRestaurants.Select(r => r.RestaurantId).ToHashSet();
            if (requestedRestIds.Any(id => !foundRestIds.Contains(id)))
            {
                return (false, "One or more associated restaurant IDs were not found or belong to an inactive/deleted organization.", null, new List<long>(), new List<Restaurant>());
            }
        }

        if (requestedOrgIds.Count > 0)
        {
            var orgSet = requestedOrgIds.ToHashSet();
            var crossTenantRest = matchedRestaurants.FirstOrDefault(r => !orgSet.Contains(r.OrganizationId));
            if (crossTenantRest != null)
            {
                return (false,
                    $"Invalid cross-tenant association: restaurant '{crossTenantRest.Name}' (#{crossTenantRest.RestaurantId}) belongs to organization #{crossTenantRest.OrganizationId}, which is not among the selected tenant(s).",
                    null, new List<long>(), new List<Restaurant>());
            }
        }
        else if (matchedRestaurants.Count > 0)
        {
            var distinctRestOrgs = matchedRestaurants.Select(r => r.OrganizationId).Distinct().ToList();
            if (distinctRestOrgs.Count > 1)
            {
                return (false,
                    "Invalid cross-tenant association: associated restaurants belong to different organizations. Specify matching organizationIds explicitly or select restaurants from a single tenant.",
                    null, new List<long>(), new List<Restaurant>());
            }
            requestedOrgIds.Add(distinctRestOrgs[0]);
        }

        long? primaryOrgId = dto.OrganizationId.HasValue
            ? dto.OrganizationId.Value
            : (requestedOrgIds.Count > 0 ? requestedOrgIds[0] : (long?)null);

        return (true, null, primaryOrgId, requestedOrgIds, matchedRestaurants);
    }

    private static object MapBrandResponse(Brand brand)
    {
        var tenants = brand.BrandTenants
            .OrderBy(bt => bt.OrganizationId)
            .Select(bt => new
            {
                id = bt.OrganizationId,
                organizationId = bt.OrganizationId,
                organizationName = bt.Organization != null ? bt.Organization.Name : $"Organization #{bt.OrganizationId}",
                status = bt.Organization?.Status ?? "Unknown"
            })
            .ToArray();

        if (tenants.Length == 0 && brand.OrganizationId.HasValue)
        {
            tenants = new[]
            {
                new
                {
                    id = brand.OrganizationId.Value,
                    organizationId = brand.OrganizationId.Value,
                    organizationName = brand.Organization != null ? brand.Organization.Name : $"Organization #{brand.OrganizationId.Value}",
                    status = brand.Organization?.Status ?? "Unknown"
                }
            };
        }

        var restaurants = brand.BrandRestaurants
            .OrderBy(br => br.RestaurantId)
            .Select(br => new
            {
                id = br.RestaurantId,
                restaurantId = br.RestaurantId,
                restaurantName = br.Restaurant != null ? br.Restaurant.Name : $"Restaurant #{br.RestaurantId}",
                code = br.Restaurant?.Code ?? "",
                organizationId = br.OrganizationId,
                organizationName = br.Organization != null ? br.Organization.Name : "",
                status = br.Restaurant?.Status ?? "Unknown"
            })
            .ToArray();

        return new
        {
            id = brand.BrandId,
            brandId = brand.BrandId,
            brandName = brand.BrandName,
            brandKey = brand.BrandKey,
            slug = brand.BrandKey,
            description = brand.Description ?? "",
            logoUrl = brand.LogoUrl ?? "",
            contactEmail = brand.ContactEmail ?? "",
            contactPhone = brand.ContactPhone ?? "",
            status = brand.Status,
            isActive = string.Equals(brand.Status, "Active", StringComparison.OrdinalIgnoreCase),
            organizationId = brand.OrganizationId,
            organizationName = brand.Organization?.Name ?? tenants.FirstOrDefault()?.organizationName ?? "",
            organizationIds = tenants.Select(t => t.organizationId).ToArray(),
            tenants,
            restaurantIds = restaurants.Select(r => r.restaurantId).ToArray(),
            restaurants,
            tenantCount = tenants.Length,
            restaurantCount = restaurants.Length,
            createdByUserId = brand.CreatedByUserId,
            updatedByUserId = brand.UpdatedByUserId,
            createdAt = brand.CreatedAt,
            updatedAt = brand.UpdatedAt
        };
    }

    private async Task<Brand?> LoadBrandGraphAsync(long id, bool asNoTracking = true)
    {
        IQueryable<Brand> query = _context.Brands
            .Include(b => b.Organization)
            .Include(b => b.BrandTenants)
                .ThenInclude(bt => bt.Organization)
            .Include(b => b.BrandRestaurants)
                .ThenInclude(br => br.Restaurant)
            .Include(b => b.BrandRestaurants)
                .ThenInclude(br => br.Organization);

        if (asNoTracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(b => b.BrandId == id && b.DeletedAt == null);
    }

    [HttpGet("brands")]
    public async Task<IActionResult> GetBrands(
        [FromQuery] string? status = null,
        [FromQuery] long? organizationId = null,
        [FromQuery] long? restaurantId = null,
        [FromQuery] string? search = null)
    {
        var query = _context.Brands
            .AsNoTracking()
            .Include(b => b.Organization)
            .Include(b => b.BrandTenants)
                .ThenInclude(bt => bt.Organization)
            .Include(b => b.BrandRestaurants)
                .ThenInclude(br => br.Restaurant)
            .Include(b => b.BrandRestaurants)
                .ThenInclude(br => br.Organization)
            .Where(b => b.DeletedAt == null);

        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "all", StringComparison.OrdinalIgnoreCase))
        {
            string normalizedStatus = status.Trim();
            if (string.Equals(normalizedStatus, "Active", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(b => b.Status == "Active");
            }
            else if (string.Equals(normalizedStatus, "Inactive", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(b => b.Status == "Inactive");
            }
            else
            {
                return BadRequest(new { success = false, message = "status filter must be 'Active', 'Inactive', or 'all'." });
            }
        }

        if (organizationId.HasValue && organizationId.Value > 0)
        {
            long orgId = organizationId.Value;
            query = query.Where(b => b.OrganizationId == orgId || b.BrandTenants.Any(bt => bt.OrganizationId == orgId));
        }

        if (restaurantId.HasValue && restaurantId.Value > 0)
        {
            long restId = restaurantId.Value;
            query = query.Where(b => b.BrandRestaurants.Any(br => br.RestaurantId == restId));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string q = search.Trim().ToLowerInvariant();
            query = query.Where(b =>
                b.BrandName.ToLower().Contains(q) ||
                b.BrandKey.ToLower().Contains(q) ||
                (b.Description != null && b.Description.ToLower().Contains(q)) ||
                (b.ContactEmail != null && b.ContactEmail.ToLower().Contains(q)));
        }

        var brands = await query
            .OrderByDescending(b => b.UpdatedAt)
            .ThenBy(b => b.BrandId)
            .ToListAsync();

        return Ok(new { success = true, data = brands.Select(MapBrandResponse) });
    }

    [HttpGet("brands/{id:long}")]
    public async Task<IActionResult> GetBrandById(long id)
    {
        var brand = await LoadBrandGraphAsync(id, asNoTracking: true);
        if (brand == null)
        {
            return NotFound(new { success = false, message = "Brand not found." });
        }

        return Ok(new { success = true, data = MapBrandResponse(brand) });
    }

    [HttpPost("brands")]
    public async Task<IActionResult> CreateBrand([FromBody] BrandUpsertDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Brand payload is required." });
        }

        var validated = ValidateAndNormalizeBrandInput(dto, isCreate: true);
        if (!validated.Ok)
        {
            return BadRequest(new { success = false, message = validated.ErrorMessage });
        }

        bool duplicateKey = await _context.Brands.AnyAsync(b => b.BrandKey == validated.BrandKey);
        if (duplicateKey)
        {
            return Conflict(new { success = false, message = $"Brand key '{validated.BrandKey}' already exists." });
        }

        var associations = await ResolveAndValidateBrandAssociationsAsync(dto);
        if (!associations.Ok)
        {
            return BadRequest(new { success = false, message = associations.ErrorMessage });
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                DateTime now = DateTime.UtcNow;
                long? actorId = GetCurrentUserId();

                var brand = new Brand
                {
                    OrganizationId = associations.PrimaryOrganizationId,
                    BrandName = validated.BrandName!,
                    BrandKey = validated.BrandKey!,
                    Description = string.IsNullOrWhiteSpace(validated.Description) ? null : validated.Description,
                    LogoUrl = string.IsNullOrWhiteSpace(validated.LogoUrl) ? null : validated.LogoUrl,
                    ContactEmail = string.IsNullOrWhiteSpace(validated.ContactEmail) ? null : validated.ContactEmail,
                    ContactPhone = string.IsNullOrWhiteSpace(validated.ContactPhone) ? null : validated.ContactPhone,
                    Status = validated.Status ?? "Active",
                    CreatedByUserId = actorId,
                    UpdatedByUserId = actorId,
                    CreatedAt = now,
                    UpdatedAt = now
                };

                _context.Brands.Add(brand);
                await _context.SaveChangesAsync();

                foreach (long orgId in associations.OrganizationIds)
                {
                    _context.BrandTenants.Add(new BrandTenant
                    {
                        BrandId = brand.BrandId,
                        OrganizationId = orgId,
                        CreatedAt = now
                    });
                }

                foreach (var rest in associations.Restaurants)
                {
                    _context.BrandRestaurants.Add(new BrandRestaurant
                    {
                        BrandId = brand.BrandId,
                        OrganizationId = rest.OrganizationId,
                        RestaurantId = rest.RestaurantId,
                        CreatedAt = now
                    });
                }

                await _context.SaveChangesAsync();
                await RecordAuditAsync("CREATE", "brands", brand.BrandId,
                    $"Created brand {brand.BrandKey} ({brand.BrandName}); tenants={associations.OrganizationIds.Count}; restaurants={associations.Restaurants.Count}");
                await _context.SaveChangesAsync();

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                var hydrated = await LoadBrandGraphAsync(brand.BrandId, asNoTracking: true);
                return StatusCode(201, new
                {
                    success = true,
                    message = "Brand created successfully.",
                    data = MapBrandResponse(hydrated ?? brand)
                });
            }
            catch (DbUpdateException)
            {
                if (tx != null) await tx.RollbackAsync();
                return Conflict(new { success = false, message = "Unable to create brand due to a duplicate key or invalid association." });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while creating the brand." });
            }
        });
    }

    [HttpPut("brands/{id:long}")]
    public async Task<IActionResult> UpdateBrand(long id, [FromBody] BrandUpsertDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Brand payload is required." });
        }

        var validated = ValidateAndNormalizeBrandInput(dto, isCreate: false);
        if (!validated.Ok)
        {
            return BadRequest(new { success = false, message = validated.ErrorMessage });
        }

        var existingSnapshot = await LoadBrandGraphAsync(id, asNoTracking: true);
        if (existingSnapshot == null)
        {
            return NotFound(new { success = false, message = "Brand not found." });
        }

        if (validated.BrandKey != null && !string.Equals(validated.BrandKey, existingSnapshot.BrandKey, StringComparison.OrdinalIgnoreCase))
        {
            bool collision = await _context.Brands.AnyAsync(b => b.BrandKey == validated.BrandKey && b.BrandId != id);
            if (collision)
            {
                return Conflict(new { success = false, message = $"Brand key '{validated.BrandKey}' already exists." });
            }
        }

        var associations = await ResolveAndValidateBrandAssociationsAsync(dto, existingSnapshot);
        if (!associations.Ok)
        {
            return BadRequest(new { success = false, message = associations.ErrorMessage });
        }

        bool orgSelectionProvided = dto.OrganizationId.HasValue || dto.OrganizationIds != null;
        bool restSelectionProvided = dto.RestaurantId.HasValue || dto.RestaurantIds != null;
        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                var entity = await LoadBrandGraphAsync(id, asNoTracking: false);
                if (entity == null)
                {
                    if (tx != null) await tx.RollbackAsync();
                    return NotFound(new { success = false, message = "Brand not found." });
                }

                DateTime now = DateTime.UtcNow;
                if (validated.BrandName != null) entity.BrandName = validated.BrandName;
                if (validated.BrandKey != null) entity.BrandKey = validated.BrandKey;
                if (dto.Description != null) entity.Description = string.IsNullOrWhiteSpace(validated.Description) ? null : validated.Description;
                if (dto.LogoUrl != null) entity.LogoUrl = string.IsNullOrWhiteSpace(validated.LogoUrl) ? null : validated.LogoUrl;
                if (dto.ContactEmail != null) entity.ContactEmail = string.IsNullOrWhiteSpace(validated.ContactEmail) ? null : validated.ContactEmail;
                if (dto.ContactPhone != null) entity.ContactPhone = string.IsNullOrWhiteSpace(validated.ContactPhone) ? null : validated.ContactPhone;
                if (validated.Status != null) entity.Status = validated.Status;

                entity.OrganizationId = associations.PrimaryOrganizationId;
                entity.UpdatedByUserId = GetCurrentUserId();
                entity.UpdatedAt = now;

                if (orgSelectionProvided || restSelectionProvided)
                {
                    var currentTenants = entity.BrandTenants.ToList();
                    if (currentTenants.Count > 0)
                    {
                        _context.BrandTenants.RemoveRange(currentTenants);
                    }
                    foreach (long orgId in associations.OrganizationIds)
                    {
                        _context.BrandTenants.Add(new BrandTenant
                        {
                            BrandId = entity.BrandId,
                            OrganizationId = orgId,
                            CreatedAt = now
                        });
                    }
                }

                if (restSelectionProvided)
                {
                    var currentRests = entity.BrandRestaurants.ToList();
                    if (currentRests.Count > 0)
                    {
                        _context.BrandRestaurants.RemoveRange(currentRests);
                    }
                    foreach (var rest in associations.Restaurants)
                    {
                        _context.BrandRestaurants.Add(new BrandRestaurant
                        {
                            BrandId = entity.BrandId,
                            OrganizationId = rest.OrganizationId,
                            RestaurantId = rest.RestaurantId,
                            CreatedAt = now
                        });
                    }
                }

                await _context.SaveChangesAsync();
                await RecordAuditAsync("UPDATE", "brands", entity.BrandId,
                    $"Updated brand {entity.BrandKey} ({entity.BrandName}); status={entity.Status}; tenants={associations.OrganizationIds.Count}; restaurants={associations.Restaurants.Count}");
                await _context.SaveChangesAsync();

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                var hydrated = await LoadBrandGraphAsync(entity.BrandId, asNoTracking: true);
                return Ok(new
                {
                    success = true,
                    message = "Brand updated successfully.",
                    data = MapBrandResponse(hydrated ?? entity)
                });
            }
            catch (DbUpdateException)
            {
                if (tx != null) await tx.RollbackAsync();
                return Conflict(new { success = false, message = "Unable to update brand due to a duplicate key or invalid association." });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while updating the brand." });
            }
        });
    }

    [HttpPatch("brands/{id:long}/status")]
    public async Task<IActionResult> SetBrandStatus(long id, [FromBody] BrandStatusDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Status payload is required." });
        }

        string? nextStatus = null;
        if (!string.IsNullOrWhiteSpace(dto.Status))
        {
            string s = dto.Status.Trim();
            if (string.Equals(s, "Active", StringComparison.OrdinalIgnoreCase)) nextStatus = "Active";
            else if (string.Equals(s, "Inactive", StringComparison.OrdinalIgnoreCase)) nextStatus = "Inactive";
        }
        else if (dto.IsActive.HasValue)
        {
            nextStatus = dto.IsActive.Value ? "Active" : "Inactive";
        }

        if (nextStatus == null)
        {
            return BadRequest(new { success = false, message = "Valid status ('Active' or 'Inactive') is required." });
        }

        var entity = await _context.Brands.FirstOrDefaultAsync(b => b.BrandId == id && b.DeletedAt == null);
        if (entity == null)
        {
            return NotFound(new { success = false, message = "Brand not found." });
        }

        try
        {
            entity.Status = nextStatus;
            entity.UpdatedByUserId = GetCurrentUserId();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            await RecordAuditAsync("UPDATE", "brands", entity.BrandId,
                $"Set brand {entity.BrandKey} status={entity.Status}; reason={dto.Reason?.Trim() ?? ""}");
            await _context.SaveChangesAsync();

            var hydrated = await LoadBrandGraphAsync(entity.BrandId, asNoTracking: true);
            return Ok(new
            {
                success = true,
                message = $"Brand marked as {entity.Status}.",
                data = MapBrandResponse(hydrated ?? entity)
            });
        }
        catch
        {
            return StatusCode(500, new { success = false, message = "An unexpected error occurred while updating brand status." });
        }
    }

    // ============================================================
    // 13. PLATFORM NOTIFICATIONS & ALERTS
    // ============================================================

    private static readonly Dictionary<string, string> CanonicalNotificationSeverities =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["INFO"] = "INFO",
            ["WARNING"] = "WARNING",
            ["CRITICAL"] = "CRITICAL",
        };

    private static readonly Dictionary<string, string> CanonicalNotificationCategories =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["Registrations"] = "Registrations",
            ["Subscriptions"] = "Subscriptions",
            ["Billing"] = "Billing",
            ["Security"] = "Security",
            ["System"] = "System",
            ["Announcements"] = "Announcements",
        };

    private static readonly Dictionary<string, string> CanonicalNotificationStatuses =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["Unread"] = "Unread",
            ["Read"] = "Read",
            ["Archived"] = "Archived",
        };

    private static readonly HashSet<string> AllowedNotificationActionModules =
        new(StringComparer.OrdinalIgnoreCase)
        {
            "dashboard",
            "tenants",
            "restaurants",
            "registrations",
            "demo-requests",
            "users",
            "branches",
            "roles",
            "subscriptions",
            "billing",
            "audit-logs",
            "security",
            "notifications",
            "system-health",
            "support",
            "settings",
        };

    private (bool Ok, long? OrganizationId, string? ErrorMessage) ResolveRequestedNotificationOrgScope(long? queryOrganizationId)
    {
        string? rawHeader = Request?.Headers["X-Organization-Id"].FirstOrDefault();
        long? headerOrgId = null;

        if (!string.IsNullOrWhiteSpace(rawHeader))
        {
            if (!long.TryParse(rawHeader.Trim(), out long parsed) || parsed <= 0)
            {
                return (false, null, "Invalid X-Organization-Id header.");
            }
            headerOrgId = parsed;
        }

        if (queryOrganizationId.HasValue && queryOrganizationId.Value <= 0)
        {
            return (false, null, "organizationId must be a positive integer.");
        }

        if (queryOrganizationId.HasValue && headerOrgId.HasValue && queryOrganizationId.Value != headerOrgId.Value)
        {
            return (false, null, "Conflicting organizationId query and X-Organization-Id header.");
        }

        return (true, queryOrganizationId ?? headerOrgId, null);
    }

    private IActionResult? AuthorizeNotificationAccess(PlatformNotification notification, long? scopedOrganizationId)
    {
        long? actorId = GetCurrentUserId();
        if (notification.TargetUserId.HasValue && (!actorId.HasValue || notification.TargetUserId.Value != actorId.Value))
        {
            return StatusCode(403, new
            {
                success = false,
                message = "You are not authorized to access a notification targeted to another administrator."
            });
        }

        if (scopedOrganizationId.HasValue && notification.OrganizationId != scopedOrganizationId.Value)
        {
            return StatusCode(403, new
            {
                success = false,
                message = "Cross-tenant notification access denied: notification does not belong to the requested organization."
            });
        }

        return null;
    }

    private static object MapNotificationResponse(PlatformNotification n)
    {
        return new
        {
            id = n.NotificationId,
            notificationId = n.NotificationId,
            scope = n.Scope,
            organizationId = n.OrganizationId,
            organizationName = n.Organization?.Name ?? (n.OrganizationId.HasValue ? $"Organization #{n.OrganizationId.Value}" : "Platform"),
            targetUserId = n.TargetUserId,
            title = n.Title,
            message = n.Message,
            category = n.Category,
            severity = n.Severity,
            status = n.Status,
            isRead = string.Equals(n.Status, "Read", StringComparison.OrdinalIgnoreCase),
            isArchived = string.Equals(n.Status, "Archived", StringComparison.OrdinalIgnoreCase),
            sourceType = n.SourceType ?? "",
            sourceRecordId = n.SourceRecordId,
            actionModule = n.ActionModule ?? "",
            actionRecordId = n.ActionRecordId,
            dedupeKey = n.DedupeKey ?? "",
            createdByUserId = n.CreatedByUserId,
            readByUserId = n.ReadByUserId,
            readAt = n.ReadAt,
            archivedByUserId = n.ArchivedByUserId,
            archivedAt = n.ArchivedAt,
            createdAt = n.CreatedAt,
            updatedAt = n.UpdatedAt
        };
    }

    private IQueryable<PlatformNotification> BuildEligibleNotificationsQuery(long? scopedOrganizationId)
    {
        long? actorId = GetCurrentUserId();
        var query = _context.PlatformNotifications
            .AsNoTracking()
            .Include(n => n.Organization)
            .Where(n => n.TargetUserId == null || (actorId.HasValue && n.TargetUserId == actorId.Value));

        if (scopedOrganizationId.HasValue)
        {
            long orgId = scopedOrganizationId.Value;
            query = query.Where(n => n.OrganizationId == orgId);
        }

        return query;
    }

    private static bool NotificationMatchesDedupeTarget(
        PlatformNotification existing,
        string scope,
        long? organizationId,
        long? targetUserId)
    {
        return string.Equals(existing.Scope, scope, StringComparison.OrdinalIgnoreCase) &&
               existing.OrganizationId == organizationId &&
               existing.TargetUserId == targetUserId;
    }

    [HttpGet("notifications")]
    public async Task<IActionResult> GetNotifications(
        [FromQuery] string? status = null,
        [FromQuery] bool? unreadOnly = null,
        [FromQuery] string? severity = null,
        [FromQuery] string? category = null,
        [FromQuery] string? type = null,
        [FromQuery] string? scope = null,
        [FromQuery] long? organizationId = null,
        [FromQuery] string? search = null,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        var query = BuildEligibleNotificationsQuery(orgScope.OrganizationId);

        string? effectiveStatus = string.IsNullOrWhiteSpace(status) && unreadOnly == true ? "Unread" : status;
        if (!string.IsNullOrWhiteSpace(effectiveStatus) && !string.Equals(effectiveStatus.Trim(), "all", StringComparison.OrdinalIgnoreCase))
        {
            string trimmedStatus = effectiveStatus.Trim();
            if (string.Equals(trimmedStatus, "active", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(n => n.Status != "Archived");
            }
            else if (CanonicalNotificationStatuses.TryGetValue(trimmedStatus, out string? normalizedStatus))
            {
                query = query.Where(n => n.Status == normalizedStatus);
            }
            else
            {
                return BadRequest(new { success = false, message = "status must be Unread, Read, Archived, active, or all." });
            }
        }

        if (!string.IsNullOrWhiteSpace(severity) && !string.Equals(severity.Trim(), "all", StringComparison.OrdinalIgnoreCase))
        {
            if (!CanonicalNotificationSeverities.TryGetValue(severity.Trim(), out string? normalizedSeverity))
            {
                return BadRequest(new { success = false, message = "severity must be INFO, WARNING, CRITICAL, or all." });
            }
            query = query.Where(n => n.Severity == normalizedSeverity);
        }

        string? effectiveCategory = !string.IsNullOrWhiteSpace(category) ? category : type;
        if (!string.IsNullOrWhiteSpace(effectiveCategory) && !string.Equals(effectiveCategory.Trim(), "all", StringComparison.OrdinalIgnoreCase))
        {
            if (!CanonicalNotificationCategories.TryGetValue(effectiveCategory.Trim(), out string? normalizedCategory))
            {
                return BadRequest(new { success = false, message = "Unsupported notification category filter." });
            }
            query = query.Where(n => n.Category == normalizedCategory);
        }

        if (!string.IsNullOrWhiteSpace(scope) && !string.Equals(scope.Trim(), "all", StringComparison.OrdinalIgnoreCase))
        {
            string trimmedScope = scope.Trim();
            if (string.Equals(trimmedScope, "Platform", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(n => n.Scope == "Platform");
            }
            else if (string.Equals(trimmedScope, "Tenant", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(n => n.Scope == "Tenant");
            }
            else
            {
                return BadRequest(new { success = false, message = "scope must be Platform, Tenant, or all." });
            }
        }

        DateTime? parsedFromUtc = null;
        if (!string.IsNullOrWhiteSpace(fromDate))
        {
            if (!DateTime.TryParse(fromDate.Trim(), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal,
                out DateTime fromDt))
            {
                return BadRequest(new { success = false, message = "fromDate must be a valid ISO or yyyy-MM-dd date." });
            }
            parsedFromUtc = fromDt.Date;
            query = query.Where(n => n.CreatedAt >= parsedFromUtc.Value);
        }

        DateTime? parsedToUtc = null;
        if (!string.IsNullOrWhiteSpace(toDate))
        {
            if (!DateTime.TryParse(toDate.Trim(), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal,
                out DateTime toDt))
            {
                return BadRequest(new { success = false, message = "toDate must be a valid ISO or yyyy-MM-dd date." });
            }
            parsedToUtc = toDt.Date.AddDays(1).AddTicks(-1);
            query = query.Where(n => n.CreatedAt <= parsedToUtc.Value);
        }

        if (parsedFromUtc.HasValue && parsedToUtc.HasValue && parsedFromUtc.Value > parsedToUtc.Value)
        {
            return BadRequest(new { success = false, message = "fromDate cannot be after toDate." });
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string q = search.Trim().ToLowerInvariant();
            query = query.Where(n =>
                n.Title.ToLower().Contains(q) ||
                n.Message.ToLower().Contains(q) ||
                n.Category.ToLower().Contains(q) ||
                (n.SourceType != null && n.SourceType.ToLower().Contains(q)) ||
                (n.Organization != null && n.Organization.Name.ToLower().Contains(q)));
        }

        int safePage = Math.Max(1, page);
        int safePageSize = Math.Clamp(pageSize, 1, 100);

        int totalCount = await query.CountAsync();
        int unreadCount = await BuildEligibleNotificationsQuery(orgScope.OrganizationId)
            .CountAsync(n => n.Status == "Unread");

        var items = await query
            .OrderByDescending(n => n.CreatedAt)
            .ThenByDescending(n => n.NotificationId)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .ToListAsync();

        int totalPages = totalCount == 0 ? 1 : (int)Math.Ceiling((double)totalCount / safePageSize);

        return Ok(new
        {
            success = true,
            data = new
            {
                items = items.Select(MapNotificationResponse),
                totalCount,
                unreadCount,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            }
        });
    }

    [HttpGet("notifications/{id:long}")]
    public async Task<IActionResult> GetNotificationById(long id, [FromQuery] long? organizationId = null)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        var entity = await _context.PlatformNotifications
            .AsNoTracking()
            .Include(n => n.Organization)
            .FirstOrDefaultAsync(n => n.NotificationId == id);

        if (entity == null)
        {
            return NotFound(new { success = false, message = "Notification not found." });
        }

        var authError = AuthorizeNotificationAccess(entity, orgScope.OrganizationId);
        if (authError != null)
        {
            return authError;
        }

        return Ok(new { success = true, data = MapNotificationResponse(entity) });
    }

    [HttpPost("notifications")]
    public async Task<IActionResult> CreateNotification([FromBody] NotificationCreateDto? dto)
    {
        if (dto == null)
        {
            return BadRequest(new { success = false, message = "Notification payload is required." });
        }

        string title = (dto.Title ?? string.Empty).Trim();
        string message = (dto.Message ?? string.Empty).Trim();
        if (title.Length < 3 || title.Length > 200)
        {
            return BadRequest(new { success = false, message = "title is required (3-200 characters)." });
        }
        if (message.Length < 3 || message.Length > 2000)
        {
            return BadRequest(new { success = false, message = "message is required (3-2000 characters)." });
        }

        string rawCategory = string.IsNullOrWhiteSpace(dto.Category) ? "System" : dto.Category.Trim();
        if (!CanonicalNotificationCategories.TryGetValue(rawCategory, out string? category))
        {
            return BadRequest(new { success = false, message = "category must be Registrations, Subscriptions, Billing, Security, System, or Announcements." });
        }

        string rawSeverity = string.IsNullOrWhiteSpace(dto.Severity) ? "INFO" : dto.Severity.Trim();
        if (!CanonicalNotificationSeverities.TryGetValue(rawSeverity, out string? severity))
        {
            return BadRequest(new { success = false, message = "severity must be INFO, WARNING, or CRITICAL." });
        }

        string scope = string.IsNullOrWhiteSpace(dto.Scope)
            ? (dto.OrganizationId.HasValue ? "Tenant" : "Platform")
            : dto.Scope.Trim();

        if (string.Equals(scope, "Platform", StringComparison.OrdinalIgnoreCase))
        {
            scope = "Platform";
            if (dto.OrganizationId.HasValue)
            {
                return BadRequest(new { success = false, message = "Platform-scoped notifications cannot specify an organizationId." });
            }
        }
        else if (string.Equals(scope, "Tenant", StringComparison.OrdinalIgnoreCase))
        {
            scope = "Tenant";
            if (!dto.OrganizationId.HasValue || dto.OrganizationId.Value <= 0)
            {
                return BadRequest(new { success = false, message = "Tenant-scoped notifications require a valid positive organizationId." });
            }
        }
        else
        {
            return BadRequest(new { success = false, message = "scope must be Platform or Tenant." });
        }

        if (dto.OrganizationId.HasValue)
        {
            bool orgExists = await _context.Organizations
                .AsNoTracking()
                .AnyAsync(o => o.OrganizationId == dto.OrganizationId.Value && o.DeletedAt == null);
            if (!orgExists)
            {
                return BadRequest(new { success = false, message = "Associated tenant organization was not found." });
            }
        }

        if (dto.TargetUserId.HasValue)
        {
            if (dto.TargetUserId.Value <= 0)
            {
                return BadRequest(new { success = false, message = "targetUserId must be a positive integer." });
            }
            bool targetUserExists = await _context.Users
                .AsNoTracking()
                .AnyAsync(u => u.UserId == dto.TargetUserId.Value && u.DeletedAt == null && u.IsActive);
            if (!targetUserExists)
            {
                return BadRequest(new { success = false, message = "Target user account was not found or is inactive." });
            }
        }

        string? actionModule = string.IsNullOrWhiteSpace(dto.ActionModule) ? null : dto.ActionModule.Trim().ToLowerInvariant();
        if (actionModule != null && !AllowedNotificationActionModules.Contains(actionModule))
        {
            return BadRequest(new { success = false, message = "Unsupported actionModule target." });
        }

        if (dto.ActionRecordId.HasValue && dto.ActionRecordId.Value <= 0)
        {
            return BadRequest(new { success = false, message = "actionRecordId must be a positive integer." });
        }

        if (dto.SourceRecordId.HasValue && dto.SourceRecordId.Value <= 0)
        {
            return BadRequest(new { success = false, message = "sourceRecordId must be a positive integer." });
        }

        // Cross-tenant record link validation when tenant-scoped
        if (dto.OrganizationId.HasValue && dto.ActionRecordId.HasValue && actionModule != null)
        {
            long orgId = dto.OrganizationId.Value;
            long recId = dto.ActionRecordId.Value;
            bool crossTenantMismatch = actionModule switch
            {
                "tenants" => recId != orgId,
                "subscriptions" => await _context.TenantSubscriptions.AsNoTracking()
                    .AnyAsync(s => s.TenantSubscriptionId == recId && s.OrganizationId != orgId),
                "billing" => await _context.SaasBillingInvoices.AsNoTracking()
                    .AnyAsync(i => i.SaasBillingInvoiceId == recId && i.OrganizationId != orgId),
                "support" => await _context.SupportTickets.AsNoTracking()
                    .AnyAsync(t => t.SupportTicketId == recId && t.OrganizationId != orgId),
                "restaurants" => await _context.Restaurants.AsNoTracking()
                    .AnyAsync(r => r.RestaurantId == recId && r.OrganizationId != orgId),
                "branches" => await _context.Branches.AsNoTracking()
                    .Include(b => b.Restaurant)
                    .AnyAsync(b => b.BranchId == recId && (b.Restaurant == null || b.Restaurant.OrganizationId != orgId)),
                "registrations" => await _context.RestaurantRegistrations.AsNoTracking()
                    .AnyAsync(r => r.RestaurantRegistrationId == recId && r.ProvisionedOrganizationId.HasValue && r.ProvisionedOrganizationId != orgId),
                _ => false
            };

            if (crossTenantMismatch)
            {
                return StatusCode(403, new
                {
                    success = false,
                    message = "Cross-tenant association rejected: referenced record belongs to a different organization."
                });
            }
        }

        string? dedupeKey = !string.IsNullOrWhiteSpace(dto.DedupeKey)
            ? dto.DedupeKey.Trim()
            : Request?.Headers["X-Idempotency-Key"].FirstOrDefault()?.Trim();

        if (!string.IsNullOrEmpty(dedupeKey))
        {
            if (dedupeKey.Length > 120)
            {
                return BadRequest(new { success = false, message = "dedupeKey cannot exceed 120 characters." });
            }

            var existing = await _context.PlatformNotifications
                .AsNoTracking()
                .Include(n => n.Organization)
                .FirstOrDefaultAsync(n => n.DedupeKey == dedupeKey);
            if (existing != null)
            {
                if (!NotificationMatchesDedupeTarget(existing, scope, dto.OrganizationId, dto.TargetUserId))
                {
                    return Conflict(new
                    {
                        success = false,
                        message = "A notification with this dedupeKey already exists for a different scope or target."
                    });
                }

                return Ok(new
                {
                    success = true,
                    deduplicated = true,
                    message = "Existing notification returned for duplicate submission / retry.",
                    data = MapNotificationResponse(existing)
                });
            }
        }
        else
        {
            dedupeKey = null;
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();
        PlatformNotification? createdNotificationToPublish = null;

        var result = await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                DateTime now = DateTime.UtcNow;
                long? actorId = GetCurrentUserId();

                var entity = new PlatformNotification
                {
                    Scope = scope,
                    OrganizationId = dto.OrganizationId,
                    TargetUserId = dto.TargetUserId,
                    Title = title,
                    Message = message,
                    Category = category,
                    Severity = severity,
                    Status = "Unread",
                    SourceType = string.IsNullOrWhiteSpace(dto.SourceType) ? "AdminManual" : dto.SourceType.Trim(),
                    SourceRecordId = dto.SourceRecordId,
                    ActionModule = actionModule,
                    ActionRecordId = dto.ActionRecordId,
                    DedupeKey = dedupeKey,
                    CreatedByUserId = actorId,
                    CreatedAt = now,
                    UpdatedAt = now
                };

                _context.PlatformNotifications.Add(entity);
                await _context.SaveChangesAsync();
                await RecordAuditAsync("CREATE", "platform_notifications", entity.NotificationId,
                    $"Created notification [{entity.Severity}/{entity.Category}] '{entity.Title}' scope={entity.Scope} org={entity.OrganizationId?.ToString() ?? "Platform"}");
                await _context.SaveChangesAsync();

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                var hydrated = await _context.PlatformNotifications
                    .AsNoTracking()
                    .Include(n => n.Organization)
                    .FirstOrDefaultAsync(n => n.NotificationId == entity.NotificationId);

                createdNotificationToPublish = hydrated ?? entity;

                return StatusCode(201, new
                {
                    success = true,
                    deduplicated = false,
                    message = "Notification created successfully.",
                    data = MapNotificationResponse(createdNotificationToPublish)
                });
            }
            catch (DbUpdateException)
            {
                if (tx != null) await tx.RollbackAsync();
                if (!string.IsNullOrEmpty(dedupeKey))
                {
                    var existing = await _context.PlatformNotifications
                        .AsNoTracking()
                        .Include(n => n.Organization)
                        .FirstOrDefaultAsync(n => n.DedupeKey == dedupeKey);
                    if (existing != null)
                    {
                        if (!NotificationMatchesDedupeTarget(existing, scope, dto.OrganizationId, dto.TargetUserId))
                        {
                            return Conflict(new
                            {
                                success = false,
                                message = "A notification with this dedupeKey already exists for a different scope or target."
                            });
                        }

                        return Ok(new
                        {
                            success = true,
                            deduplicated = true,
                            message = "Existing notification returned for duplicate submission / retry.",
                            data = MapNotificationResponse(existing)
                        });
                    }
                }
                return Conflict(new { success = false, message = "Unable to create notification due to a duplicate key or constraint conflict." });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while creating the notification." });
            }
        });

        if (createdNotificationToPublish != null && _notificationPublisher != null)
        {
            try
            {
                await _notificationPublisher.PublishNotificationCreatedAsync(createdNotificationToPublish);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Non-fatal SignalR publish failure for NotificationCreated #{NotificationId}.", createdNotificationToPublish.NotificationId);
            }
        }

        return result;
    }

    [HttpPatch("notifications/{id:long}/read")]
    public async Task<IActionResult> MarkNotificationRead(long id, [FromQuery] long? organizationId = null)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        var entity = await _context.PlatformNotifications
            .AsNoTracking()
            .Include(n => n.Organization)
            .FirstOrDefaultAsync(n => n.NotificationId == id);

        if (entity == null)
        {
            return NotFound(new { success = false, message = "Notification not found." });
        }

        var authError = AuthorizeNotificationAccess(entity, orgScope.OrganizationId);
        if (authError != null)
        {
            return authError;
        }

        if (string.Equals(entity.Status, "Archived", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Archived notifications cannot be marked as read." });
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();
        PlatformNotification? readNotificationToPublish = null;

        var result = await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                var tracked = await _context.PlatformNotifications
                    .Include(n => n.Organization)
                    .FirstAsync(n => n.NotificationId == id);

                DateTime now = DateTime.UtcNow;
                bool statusChanged = false;
                if (!string.Equals(tracked.Status, "Read", StringComparison.OrdinalIgnoreCase))
                {
                    tracked.Status = "Read";
                    tracked.ReadAt ??= now;
                    tracked.ReadByUserId ??= GetCurrentUserId();
                    tracked.UpdatedAt = now;

                    await _context.SaveChangesAsync();
                    await RecordAuditAsync("UPDATE", "platform_notifications", tracked.NotificationId,
                        $"Marked notification #{tracked.NotificationId} as Read");
                    await _context.SaveChangesAsync();
                    statusChanged = true;
                }

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                if (statusChanged)
                {
                    readNotificationToPublish = tracked;
                }

                return Ok(new
                {
                    success = true,
                    message = "Notification marked as read.",
                    data = MapNotificationResponse(tracked)
                });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while updating the notification." });
            }
        });

        if (readNotificationToPublish != null && _notificationPublisher != null)
        {
            try
            {
                await _notificationPublisher.PublishNotificationReadAsync(readNotificationToPublish);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Non-fatal SignalR publish failure for NotificationRead #{NotificationId}.", readNotificationToPublish.NotificationId);
            }
        }

        return result;
    }

    [HttpPost("notifications/read-all")]
    [HttpPatch("notifications/read-all")]
    public async Task<IActionResult> MarkAllNotificationsRead(
        [FromBody] NotificationReadAllDto? dto = null,
        [FromQuery] long? organizationId = null,
        [FromQuery] string? category = null,
        [FromQuery] string? severity = null,
        [FromQuery] string? scope = null)
    {
        long? requestedOrgId = organizationId ?? dto?.OrganizationId;
        var orgScope = ResolveRequestedNotificationOrgScope(requestedOrgId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        string? filterScope = !string.IsNullOrWhiteSpace(scope) ? scope.Trim() : dto?.Scope?.Trim();
        string? normalizedScope = null;
        if (!string.IsNullOrWhiteSpace(filterScope) && !string.Equals(filterScope, "all", StringComparison.OrdinalIgnoreCase))
        {
            if (string.Equals(filterScope, "Platform", StringComparison.OrdinalIgnoreCase))
            {
                normalizedScope = "Platform";
            }
            else if (string.Equals(filterScope, "Tenant", StringComparison.OrdinalIgnoreCase))
            {
                normalizedScope = "Tenant";
            }
            else
            {
                return BadRequest(new { success = false, message = "scope must be Platform, Tenant, or all." });
            }
        }

        string? filterCategory = !string.IsNullOrWhiteSpace(category) ? category.Trim() : dto?.Category?.Trim();
        string? normalizedCategory = null;
        if (!string.IsNullOrWhiteSpace(filterCategory) && !string.Equals(filterCategory, "all", StringComparison.OrdinalIgnoreCase))
        {
            if (!CanonicalNotificationCategories.TryGetValue(filterCategory, out normalizedCategory))
            {
                return BadRequest(new { success = false, message = "Unsupported notification category filter." });
            }
        }

        string? filterSeverity = !string.IsNullOrWhiteSpace(severity) ? severity.Trim() : dto?.Severity?.Trim();
        string? normalizedSeverity = null;
        if (!string.IsNullOrWhiteSpace(filterSeverity) && !string.Equals(filterSeverity, "all", StringComparison.OrdinalIgnoreCase))
        {
            if (!CanonicalNotificationSeverities.TryGetValue(filterSeverity, out normalizedSeverity))
            {
                return BadRequest(new { success = false, message = "severity must be INFO, WARNING, CRITICAL, or all." });
            }
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();
        (long? ActorId, long? OrgId, int UpdatedCount, int RemainingUnread, bool UserTargetedOnly)? allReadToPublish = null;

        var result = await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                long? actorId = GetCurrentUserId();
                var query = _context.PlatformNotifications
                    .Where(n => n.Status == "Unread" &&
                                (n.TargetUserId == null || (actorId.HasValue && n.TargetUserId == actorId.Value)));

                if (orgScope.OrganizationId.HasValue)
                {
                    long orgId = orgScope.OrganizationId.Value;
                    query = query.Where(n => n.OrganizationId == orgId);
                }
                if (normalizedScope != null)
                {
                    query = query.Where(n => n.Scope == normalizedScope);
                }
                if (normalizedCategory != null)
                {
                    query = query.Where(n => n.Category == normalizedCategory);
                }
                if (normalizedSeverity != null)
                {
                    query = query.Where(n => n.Severity == normalizedSeverity);
                }

                var targets = await query.ToListAsync();
                DateTime now = DateTime.UtcNow;

                foreach (var n in targets)
                {
                    n.Status = "Read";
                    n.ReadAt ??= now;
                    n.ReadByUserId ??= actorId;
                    n.UpdatedAt = now;
                }

                if (targets.Count > 0)
                {
                    await _context.SaveChangesAsync();
                    await RecordAuditAsync("UPDATE", "platform_notifications", null,
                        $"Marked {targets.Count} notification(s) as Read (org={orgScope.OrganizationId?.ToString() ?? "All"})");
                    await _context.SaveChangesAsync();
                }

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                int remainingUnread = await BuildEligibleNotificationsQuery(orgScope.OrganizationId)
                    .CountAsync(n => n.Status == "Unread");

                if (targets.Count > 0)
                {
                    bool userTargetedOnly = actorId.HasValue && targets.All(t => t.TargetUserId == actorId.Value);
                    allReadToPublish = (actorId, orgScope.OrganizationId, targets.Count, remainingUnread, userTargetedOnly);
                }

                return Ok(new
                {
                    success = true,
                    message = targets.Count > 0
                        ? $"Marked {targets.Count} notification(s) as read."
                        : "No unread notifications matched the current scope.",
                    data = new
                    {
                        updatedCount = targets.Count,
                        unreadCount = remainingUnread
                    }
                });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while marking notifications as read." });
            }
        });

        if (allReadToPublish.HasValue && _notificationPublisher != null)
        {
            var p = allReadToPublish.Value;
            try
            {
                await _notificationPublisher.PublishNotificationsAllReadAsync(
                    p.ActorId,
                    p.OrgId,
                    p.UpdatedCount,
                    p.RemainingUnread,
                    normalizedScope,
                    normalizedCategory,
                    normalizedSeverity,
                    p.UserTargetedOnly);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Non-fatal SignalR publish failure for NotificationsAllRead.");
            }
        }

        return result;
    }

    [HttpPatch("notifications/{id:long}/archive")]
    public async Task<IActionResult> ArchiveNotification(long id, [FromQuery] long? organizationId = null)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        var entity = await _context.PlatformNotifications
            .AsNoTracking()
            .Include(n => n.Organization)
            .FirstOrDefaultAsync(n => n.NotificationId == id);

        if (entity == null)
        {
            return NotFound(new { success = false, message = "Notification not found." });
        }

        var authError = AuthorizeNotificationAccess(entity, orgScope.OrganizationId);
        if (authError != null)
        {
            return authError;
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();
        (PlatformNotification Notification, bool WasUnread)? archivedToPublish = null;

        var result = await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn)
            {
                _context.ChangeTracker.Clear();
            }

            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                var tracked = await _context.PlatformNotifications
                    .Include(n => n.Organization)
                    .FirstAsync(n => n.NotificationId == id);

                DateTime now = DateTime.UtcNow;
                bool statusChanged = false;
                bool wasUnread = string.Equals(tracked.Status, "Unread", StringComparison.OrdinalIgnoreCase);
                if (!string.Equals(tracked.Status, "Archived", StringComparison.OrdinalIgnoreCase))
                {
                    tracked.Status = "Archived";
                    tracked.ArchivedAt ??= now;
                    tracked.ArchivedByUserId ??= GetCurrentUserId();
                    tracked.UpdatedAt = now;

                    await _context.SaveChangesAsync();
                    await RecordAuditAsync("UPDATE", "platform_notifications", tracked.NotificationId,
                        $"Archived notification #{tracked.NotificationId}");
                    await _context.SaveChangesAsync();
                    statusChanged = true;
                }

                if (tx != null)
                {
                    await tx.CommitAsync();
                }

                if (statusChanged)
                {
                    archivedToPublish = (tracked, wasUnread);
                }

                return Ok(new
                {
                    success = true,
                    message = "Notification archived.",
                    data = MapNotificationResponse(tracked)
                });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while archiving the notification." });
            }
        });

        if (archivedToPublish.HasValue && _notificationPublisher != null)
        {
            try
            {
                await _notificationPublisher.PublishNotificationArchivedAsync(
                    archivedToPublish.Value.Notification,
                    archivedToPublish.Value.WasUnread);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Non-fatal SignalR publish failure for NotificationArchived #{NotificationId}.", archivedToPublish.Value.Notification.NotificationId);
            }
        }

        return result;
    }

    // ============================================================
    // 14. SESSION MANAGEMENT & ACCOUNT SECURITY
    // ============================================================

    private static object MapUserSessionResponse(UserSession s, DateTime utcNow, string? currentSid)
    {
        string effectiveStatus = SessionSecurityService.ComputeEffectiveStatus(s, utcNow);
        return new
        {
            id = s.UserSessionId,
            sessionId = s.UserSessionId,
            sessionKeyPrefix = s.SessionKey.Length > 8 ? $"{s.SessionKey.Substring(0, 8)}..." : s.SessionKey,
            userId = s.UserId,
            username = s.User?.UserName ?? $"user_{s.UserId}",
            fullName = s.User?.FullName ?? s.User?.UserName ?? $"User #{s.UserId}",
            email = s.User?.Email ?? "",
            roleName = s.RoleName,
            organizationId = s.OrganizationId,
            organizationName = s.Organization?.Name ?? (s.OrganizationId.HasValue ? $"Organization #{s.OrganizationId.Value}" : "Platform"),
            restaurantId = s.RestaurantId,
            branchId = s.BranchId,
            ipAddress = s.IpAddress ?? "Unavailable",
            deviceSummary = s.DeviceSummary ?? "Unavailable",
            userAgent = s.UserAgent ?? "",
            status = effectiveStatus,
            isCurrentSession = !string.IsNullOrWhiteSpace(currentSid) &&
                               string.Equals(s.SessionKey, currentSid, StringComparison.Ordinal),
            createdAt = s.CreatedAt,
            lastActivityAt = s.LastActivityAt,
            expiresAt = s.ExpiresAt,
            revokedAt = s.RevokedAt,
            revokedByUserId = s.RevokedByUserId,
            revokedByUsername = s.RevokedByUser?.UserName ?? (s.RevokedByUserId.HasValue ? $"User #{s.RevokedByUserId.Value}" : null),
            revocationReason = s.RevocationReason ?? ""
        };
    }

    private async Task<bool> UserBelongsToOrganizationAsync(long userId, long organizationId)
    {
        bool hasWorkspace = await _context.UserWorkspaceAccesses
            .AsNoTracking()
            .AnyAsync(w => w.UserId == userId && w.OrganizationId == organizationId && w.IsActive);
        if (hasWorkspace) return true;

        var user = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);
        if (user?.BranchId != null)
        {
            bool branchMatch = await _context.Branches
                .AsNoTracking()
                .Include(b => b.Restaurant)
                .AnyAsync(b => b.BranchId == user.BranchId.Value &&
                               b.DeletedAt == null &&
                               b.Restaurant != null &&
                               b.Restaurant.OrganizationId == organizationId);
            if (branchMatch) return true;
        }

        return await _context.UserSessions
            .AsNoTracking()
            .AnyAsync(s => s.UserId == userId && s.OrganizationId == organizationId);
    }

    [HttpGet("sessions")]
    public async Task<IActionResult> GetSessions(
        [FromQuery] long? userId = null,
        [FromQuery] long? organizationId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        if (userId.HasValue && userId.Value <= 0)
        {
            return BadRequest(new { success = false, message = "userId must be a positive integer." });
        }

        DateTime utcNow = DateTime.UtcNow;
        var baseQuery = _context.UserSessions
            .AsNoTracking()
            .Include(s => s.User)
            .Include(s => s.Organization)
            .Include(s => s.RevokedByUser)
            .AsQueryable();

        if (orgScope.OrganizationId.HasValue)
        {
            long orgId = orgScope.OrganizationId.Value;
            baseQuery = baseQuery.Where(s => s.OrganizationId == orgId);
        }

        if (userId.HasValue)
        {
            long targetUid = userId.Value;
            baseQuery = baseQuery.Where(s => s.UserId == targetUid);
        }

        int activeCount = await baseQuery.CountAsync(s => s.RevokedAt == null && s.Status == "Active" && s.ExpiresAt > utcNow);
        int revokedCount = await baseQuery.CountAsync(s => s.RevokedAt != null || s.Status == "Revoked");
        int expiredCount = await baseQuery.CountAsync(s => s.RevokedAt == null && s.Status != "Revoked" && (s.Status == "Expired" || s.ExpiresAt <= utcNow));

        var query = baseQuery;

        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status.Trim(), "all", StringComparison.OrdinalIgnoreCase))
        {
            string normStatus = status.Trim();
            if (string.Equals(normStatus, "Active", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(s => s.RevokedAt == null && s.Status == "Active" && s.ExpiresAt > utcNow);
            }
            else if (string.Equals(normStatus, "Revoked", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(s => s.RevokedAt != null || s.Status == "Revoked");
            }
            else if (string.Equals(normStatus, "Expired", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(s => s.RevokedAt == null && s.Status != "Revoked" && (s.Status == "Expired" || s.ExpiresAt <= utcNow));
            }
            else
            {
                return BadRequest(new { success = false, message = "status must be Active, Revoked, Expired, or all." });
            }
        }

        DateTime? parsedFromUtc = null;
        if (!string.IsNullOrWhiteSpace(fromDate))
        {
            if (!DateTime.TryParse(fromDate.Trim(), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal,
                out DateTime fromDt))
            {
                return BadRequest(new { success = false, message = "fromDate must be a valid ISO or yyyy-MM-dd date." });
            }
            parsedFromUtc = fromDt.Date;
            query = query.Where(s => s.CreatedAt >= parsedFromUtc.Value);
        }

        DateTime? parsedToUtc = null;
        if (!string.IsNullOrWhiteSpace(toDate))
        {
            if (!DateTime.TryParse(toDate.Trim(), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal,
                out DateTime toDt))
            {
                return BadRequest(new { success = false, message = "toDate must be a valid ISO or yyyy-MM-dd date." });
            }
            parsedToUtc = toDt.Date.AddDays(1).AddTicks(-1);
            query = query.Where(s => s.CreatedAt <= parsedToUtc.Value);
        }

        if (parsedFromUtc.HasValue && parsedToUtc.HasValue && parsedFromUtc.Value > parsedToUtc.Value)
        {
            return BadRequest(new { success = false, message = "fromDate cannot be after toDate." });
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string q = search.Trim().ToLowerInvariant();
            query = query.Where(s =>
                s.RoleName.ToLower().Contains(q) ||
                (s.IpAddress != null && s.IpAddress.ToLower().Contains(q)) ||
                (s.DeviceSummary != null && s.DeviceSummary.ToLower().Contains(q)) ||
                (s.User != null && (
                    s.User.UserName.ToLower().Contains(q) ||
                    (s.User.FullName != null && s.User.FullName.ToLower().Contains(q)) ||
                    s.User.Email.ToLower().Contains(q))) ||
                (s.Organization != null && s.Organization.Name.ToLower().Contains(q)));
        }

        int safePage = Math.Max(1, page);
        int safePageSize = Math.Clamp(pageSize, 1, 100);
        int totalCount = await query.CountAsync();
        int totalPages = totalCount == 0 ? 1 : (int)Math.Ceiling((double)totalCount / safePageSize);

        var items = await query
            .OrderByDescending(s => s.LastActivityAt)
            .ThenByDescending(s => s.UserSessionId)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .ToListAsync();

        string? currentSid = User.FindFirstValue("sid");

        return Ok(new
        {
            success = true,
            data = new
            {
                items = items.Select(s => MapUserSessionResponse(s, utcNow, currentSid)),
                totalCount,
                activeCount,
                revokedCount,
                expiredCount,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            }
        });
    }

    [HttpGet("sessions/{id:long}")]
    public async Task<IActionResult> GetSessionById(long id, [FromQuery] long? organizationId = null)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        var session = await _context.UserSessions
            .AsNoTracking()
            .Include(s => s.User)
            .Include(s => s.Organization)
            .Include(s => s.RevokedByUser)
            .FirstOrDefaultAsync(s => s.UserSessionId == id);

        if (session == null)
        {
            return NotFound(new { success = false, message = "Session not found." });
        }

        if (orgScope.OrganizationId.HasValue && session.OrganizationId != orgScope.OrganizationId.Value)
        {
            return StatusCode(403, new
            {
                success = false,
                message = "Cross-tenant session access denied: session does not belong to the requested organization."
            });
        }

        return Ok(new
        {
            success = true,
            data = MapUserSessionResponse(session, DateTime.UtcNow, User.FindFirstValue("sid"))
        });
    }

    [HttpPatch("sessions/{id:long}/revoke")]
    public async Task<IActionResult> RevokeSession(
        long id,
        [FromBody] SessionRevokeDto? dto,
        [FromQuery] long? organizationId = null)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        string reason = (dto?.Reason ?? string.Empty).Trim();
        if (reason.Length < 3 || reason.Length > 500)
        {
            return BadRequest(new { success = false, message = "Revocation reason is required (3-500 characters)." });
        }

        var session = await _context.UserSessions
            .Include(s => s.User)
            .Include(s => s.Organization)
            .Include(s => s.RevokedByUser)
            .FirstOrDefaultAsync(s => s.UserSessionId == id);

        if (session == null)
        {
            return NotFound(new { success = false, message = "Session not found." });
        }

        if (orgScope.OrganizationId.HasValue && session.OrganizationId != orgScope.OrganizationId.Value)
        {
            return StatusCode(403, new
            {
                success = false,
                message = "Cross-tenant session revocation denied: session does not belong to the requested organization."
            });
        }

        if (session.RevokedAt != null || string.Equals(session.Status, "Revoked", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Session is already revoked." });
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();
        string? revokedSessionKey = null;
        string? revokedReason = null;

        var result = await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn) _context.ChangeTracker.Clear();
            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                var tracked = useTxn
                    ? await _context.UserSessions
                        .Include(s => s.User)
                        .Include(s => s.Organization)
                        .Include(s => s.RevokedByUser)
                        .FirstAsync(s => s.UserSessionId == id)
                    : session;

                DateTime utcNow = DateTime.UtcNow;
                long? actorId = GetCurrentUserId();

                tracked.Status = "Revoked";
                tracked.RevokedAt = utcNow;
                tracked.RevokedByUserId = actorId;
                tracked.RevocationReason = reason;
                tracked.UpdatedAt = utcNow;

                await _context.SaveChangesAsync();
                await RecordAuditAsync("REVOKE", "user_sessions", tracked.UserSessionId,
                    $"Revoked session #{tracked.UserSessionId} for userId={tracked.UserId} ({tracked.User?.UserName ?? "unknown"}); reason={reason}");
                await _context.SaveChangesAsync();

                if (tx != null) await tx.CommitAsync();

                revokedSessionKey = tracked.SessionKey;
                revokedReason = reason;

                var hydrated = await _context.UserSessions
                    .AsNoTracking()
                    .Include(s => s.User)
                    .Include(s => s.Organization)
                    .Include(s => s.RevokedByUser)
                    .FirstOrDefaultAsync(s => s.UserSessionId == id);

                return Ok(new
                {
                    success = true,
                    message = "Session revoked successfully.",
                    data = MapUserSessionResponse(hydrated ?? tracked, utcNow, User.FindFirstValue("sid"))
                });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while revoking the session." });
            }
        });

        if (!string.IsNullOrWhiteSpace(revokedSessionKey) && _notificationPublisher != null)
        {
            try
            {
                await _notificationPublisher.RevokeSessionConnectionsAsync(revokedSessionKey, revokedReason ?? "Session revoked.");
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Non-fatal SignalR connection eviction failure for revoked session #{SessionId}.", id);
            }
        }

        return result;
    }

    [HttpPost("users/{userId:long}/revoke-sessions")]
    public async Task<IActionResult> RevokeAllUserSessions(
        long userId,
        [FromBody] RevokeUserSessionsDto? dto,
        [FromQuery] long? organizationId = null)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId ?? dto?.OrganizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        string reason = (dto?.Reason ?? string.Empty).Trim();
        if (reason.Length < 3 || reason.Length > 500)
        {
            return BadRequest(new { success = false, message = "Revocation reason is required (3-500 characters)." });
        }

        var targetUser = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);

        if (targetUser == null)
        {
            return NotFound(new { success = false, message = "User not found." });
        }

        if (orgScope.OrganizationId.HasValue && !await UserBelongsToOrganizationAsync(userId, orgScope.OrganizationId.Value))
        {
            return StatusCode(403, new
            {
                success = false,
                message = "Cross-tenant session revocation denied: target user does not belong to the requested organization."
            });
        }

        bool useTxn = _context.Database.IsRelational();
        var strategy = _context.Database.CreateExecutionStrategy();
        (bool ShouldEvict, string? ExcludeSid)? evictUsersInfo = null;

        var result = await strategy.ExecuteAsync<IActionResult>(async () =>
        {
            if (useTxn) _context.ChangeTracker.Clear();
            await using var tx = useTxn ? await _context.Database.BeginTransactionAsync() : null;
            try
            {
                string? excludeSid = dto?.ExcludeCurrentSession == true ? User.FindFirstValue("sid") : null;
                long? actorId = GetCurrentUserId();
                DateTime utcNow = DateTime.UtcNow;

                var query = _context.UserSessions
                    .Where(s => s.UserId == userId && s.RevokedAt == null && s.Status == "Active" && s.ExpiresAt > utcNow);

                if (orgScope.OrganizationId.HasValue)
                {
                    long orgId = orgScope.OrganizationId.Value;
                    query = query.Where(s => s.OrganizationId == orgId);
                }

                if (!string.IsNullOrWhiteSpace(excludeSid))
                {
                    query = query.Where(s => s.SessionKey != excludeSid);
                }

                var targets = await query.ToListAsync();
                foreach (var s in targets)
                {
                    s.Status = "Revoked";
                    s.RevokedAt = utcNow;
                    s.RevokedByUserId = actorId;
                    s.RevocationReason = reason;
                    s.UpdatedAt = utcNow;
                }

                if (targets.Count > 0)
                {
                    await _context.SaveChangesAsync();
                }

                await RecordAuditAsync("REVOKE_ALL", "user_sessions", userId,
                    $"Revoked {targets.Count} active session(s) for userId={userId} ({targetUser.UserName}); reason={reason}");
                await _context.SaveChangesAsync();

                if (tx != null) await tx.CommitAsync();

                if (targets.Count > 0)
                {
                    evictUsersInfo = (true, excludeSid);
                }

                return Ok(new
                {
                    success = true,
                    message = targets.Count > 0
                        ? $"Revoked {targets.Count} active session(s) for {targetUser.UserName}."
                        : $"No active sessions remained for {targetUser.UserName}.",
                    data = new
                    {
                        userId,
                        username = targetUser.UserName,
                        revokedCount = targets.Count
                    }
                });
            }
            catch
            {
                if (tx != null) await tx.RollbackAsync();
                return StatusCode(500, new { success = false, message = "An unexpected error occurred while revoking user sessions." });
            }
        });

        if (evictUsersInfo.HasValue && _notificationPublisher != null)
        {
            try
            {
                await _notificationPublisher.RevokeUserConnectionsAsync(
                    userId,
                    evictUsersInfo.Value.ExcludeSid,
                    reason);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Non-fatal SignalR connection eviction failure for user #{UserId}.", userId);
            }
        }

        return result;
    }

    // ============================================================
    // 16. SECURITY OVERVIEW, LOCKOUT VISIBILITY & ACCOUNT UNLOCK (PHASE 3.93)
    // ============================================================

    [HttpGet("security/overview")]
    public async Task<IActionResult> GetSecurityOverview(
        [FromQuery] long? organizationId = null,
        [FromQuery] int hours = 24)
    {
        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        int clampedHours = Math.Clamp(hours, 1, 720);
        DateTime utcNow = DateTime.UtcNow;
        DateTime windowStart = utcNow.AddHours(-clampedHours);

        var allUsers = await _context.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Where(u => u.DeletedAt == null)
            .OrderBy(u => u.UserId)
            .ToListAsync();

        var workspaceLinks = await _context.UserWorkspaceAccesses
            .AsNoTracking()
            .Include(w => w.Organization)
            .Where(w => w.IsActive)
            .ToListAsync();

        var branchOrgLookup = await _context.Branches
            .AsNoTracking()
            .Include(b => b.Restaurant)
            .ThenInclude(r => r!.Organization)
            .Where(b => b.DeletedAt == null && b.Restaurant != null)
            .ToDictionaryAsync(
                b => b.BranchId,
                b => new
                {
                    OrganizationId = (long?)b.Restaurant!.OrganizationId,
                    OrganizationName = b.Restaurant.Organization != null ? b.Restaurant.Organization.Name : null
                });

        var workspaceByUser = workspaceLinks
            .GroupBy(w => w.UserId)
            .ToDictionary(g => g.Key, g => g.ToList());

        HashSet<long>? sessionScopedUserIds = null;
        if (orgScope.OrganizationId.HasValue)
        {
            long targetOrgId = orgScope.OrganizationId.Value;
            sessionScopedUserIds = (await _context.UserSessions
                .AsNoTracking()
                .Where(s => s.OrganizationId == targetOrgId)
                .Select(s => s.UserId)
                .Distinct()
                .ToListAsync())
                .ToHashSet();
        }

        var userRows = new List<object>();
        var scopedUserIds = new HashSet<long>();
        int mfaEnabledCount = 0;
        int privilegedUsersCount = 0;
        int privilegedMfaEnabledCount = 0;
        int currentlyLockedCount = 0;
        var lockedAccounts = new List<object>();

        var privilegedRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "PlatformSuperAdmin",
            "OrgAdmin",
            "RestaurantAdmin",
            "Admin"
        };

        foreach (var u in allUsers)
        {
            long? resolvedOrgId = null;
            string? resolvedOrgName = null;

            if (u.BranchId.HasValue && branchOrgLookup.TryGetValue(u.BranchId.Value, out var bOrg))
            {
                resolvedOrgId = bOrg.OrganizationId;
                resolvedOrgName = bOrg.OrganizationName;
            }
            else if (workspaceByUser.TryGetValue(u.UserId, out var uLinks) && uLinks.Count > 0)
            {
                resolvedOrgId = uLinks[0].OrganizationId;
                resolvedOrgName = uLinks[0].Organization?.Name;
            }

            if (orgScope.OrganizationId.HasValue)
            {
                long targetOrgId = orgScope.OrganizationId.Value;
                bool belongsByBranch = resolvedOrgId == targetOrgId;
                bool belongsByWorkspace = workspaceByUser.TryGetValue(u.UserId, out var links) &&
                    links.Any(l => l.OrganizationId == targetOrgId);
                bool belongsBySession = sessionScopedUserIds != null && sessionScopedUserIds.Contains(u.UserId);
                if (!belongsByBranch && !belongsByWorkspace && !belongsBySession)
                {
                    continue;
                }
            }

            scopedUserIds.Add(u.UserId);
            string roleName = u.Role?.RoleName ?? string.Empty;
            bool isPrivileged = privilegedRoles.Contains(roleName);
            bool isLocked = u.LockoutUntil.HasValue && u.LockoutUntil.Value > utcNow;

            if (u.MfaEnabled) mfaEnabledCount++;
            if (isPrivileged)
            {
                privilegedUsersCount++;
                if (u.MfaEnabled) privilegedMfaEnabledCount++;
            }
            if (isLocked) currentlyLockedCount++;

            var row = new
            {
                userId = u.UserId,
                username = u.UserName,
                fullName = u.FullName ?? u.UserName,
                email = u.Email,
                roleName,
                isActive = u.IsActive,
                organizationId = resolvedOrgId,
                organizationName = resolvedOrgName ?? "Platform / Global",
                failedLoginAttempts = u.FailedLoginAttempts,
                lockoutUntil = u.LockoutUntil,
                isLocked,
                lastFailedLoginAt = u.LastFailedLoginAt,
                lastLogin = u.LastLogin,
                mfaEnabled = u.MfaEnabled,
                mfaEnrolledAt = u.MfaEnrolledAt
            };

            userRows.Add(row);
            if (isLocked)
            {
                lockedAccounts.Add(row);
            }
        }

        string[] securityActions =
        {
            "LOGIN_FAILED",
            "ACCOUNT_LOCKED",
            "LOGIN_BLOCKED_LOCKED",
            "LOGIN_RATE_LIMITED",
            "LOGIN_MFA_CHALLENGE",
            "LOGIN_SUCCESS",
            "MFA_FAILED",
            "MFA_ENROLLED",
            "MFA_ENROLL_STARTED",
            "MFA_ENROLL_FAILED",
            "MFA_DISABLED",
            "MFA_DISABLE_FAILED",
            "ACCOUNT_UNLOCKED"
        };

        string[] failureActions =
        {
            "LOGIN_FAILED",
            "MFA_FAILED",
            "LOGIN_BLOCKED_LOCKED",
            "LOGIN_RATE_LIMITED"
        };

        var recentEvents = new List<object>();
        int failedLoginsCount = 0;
        int lockoutEventsCount = 0;

        try
        {
            var eventsQuery = _context.AuditLogs
                .AsNoTracking()
                .Where(a => a.CreatedAt >= windowStart && securityActions.Contains(a.Action));

            if (orgScope.OrganizationId.HasValue)
            {
                eventsQuery = eventsQuery.Where(a => a.UserId.HasValue && scopedUserIds.Contains(a.UserId.Value));
            }

            var eventList = await eventsQuery
                .OrderByDescending(a => a.CreatedAt)
                .ThenByDescending(a => a.LogId)
                .Take(100)
                .ToListAsync();

            failedLoginsCount = await eventsQuery.CountAsync(a => failureActions.Contains(a.Action));
            lockoutEventsCount = await eventsQuery.CountAsync(a => a.Action == "ACCOUNT_LOCKED");

            foreach (var ev in eventList)
            {
                recentEvents.Add(new
                {
                    logId = ev.LogId,
                    userId = ev.UserId,
                    username = ev.Username ?? "System",
                    action = ev.Action,
                    tableName = ev.TableName,
                    recordId = ev.RecordId,
                    details = ev.NewValue,
                    ipAddress = ev.IpAddress,
                    severity = ev.Severity,
                    createdAt = ev.CreatedAt
                });
            }
        }
        catch
        {
            // Keep overview responsive even if audit_logs schema on legacy DB has pending columns.
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                windowHours = clampedHours,
                summary = new
                {
                    totalUsers = userRows.Count,
                    mfaEnabledCount,
                    privilegedUsersCount,
                    privilegedMfaEnabledCount,
                    currentlyLockedCount,
                    failedLoginsWindow = failedLoginsCount,
                    lockoutEventsWindow = lockoutEventsCount
                },
                users = userRows,
                lockedAccounts,
                recentSecurityEvents = recentEvents
            }
        });
    }

    [HttpPost("users/{userId:long}/unlock")]
    public async Task<IActionResult> UnlockUserAccount(
        long userId,
        [FromQuery] long? organizationId = null,
        [FromBody] HMS.DTOs.SuperAdminUnlockUserRequestDto? dto = null)
    {
        if (userId <= 0)
        {
            return BadRequest(new { success = false, message = "userId must be a positive integer." });
        }

        var orgScope = ResolveRequestedNotificationOrgScope(organizationId);
        if (!orgScope.Ok)
        {
            return BadRequest(new { success = false, message = orgScope.ErrorMessage });
        }

        string reason = (dto?.Reason ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(reason))
        {
            return BadRequest(new { success = false, message = "An unlock reason is required for audit compliance." });
        }

        if (reason.Length > 500)
        {
            reason = reason[..500];
        }

        var targetUser = await _context.Users
            .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);

        if (targetUser == null)
        {
            return NotFound(new { success = false, message = "User account not found." });
        }

        if (orgScope.OrganizationId.HasValue && !await UserBelongsToOrganizationAsync(userId, orgScope.OrganizationId.Value))
        {
            return StatusCode(403, new
            {
                success = false,
                message = "Cross-tenant unlock denied: target user does not belong to the requested organization."
            });
        }

        DateTime utcNow = DateTime.UtcNow;
        int previousAttempts = targetUser.FailedLoginAttempts;
        DateTime? previousLockoutUntil = targetUser.LockoutUntil;

        targetUser.FailedLoginAttempts = 0;
        targetUser.LockoutUntil = null;
        targetUser.UpdatedAt = utcNow;

        long? actorId = GetCurrentUserId();
        string actorName = User.Identity?.Name ?? $"User #{actorId}";

        _context.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Username = targetUser.UserName,
            Action = "ACCOUNT_UNLOCKED",
            TableName = "users",
            RecordId = userId.ToString(),
            OldValue = JsonSerializer.Serialize(new { failedAttempts = previousAttempts, lockoutUntil = previousLockoutUntil }),
            NewValue = JsonSerializer.Serialize(new { unlockedByUserId = actorId, unlockedBy = actorName, reason }),
            IpAddress = HttpContext?.Connection?.RemoteIpAddress?.ToString(),
            Severity = "WARN",
            CreatedAt = utcNow
        });

        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = $"Account for {targetUser.UserName} has been unlocked and failed-attempt counters were reset.",
            data = new
            {
                userId = targetUser.UserId,
                username = targetUser.UserName,
                failedLoginAttempts = targetUser.FailedLoginAttempts,
                lockoutUntil = targetUser.LockoutUntil,
                isLocked = false
            }
        });
    }
}

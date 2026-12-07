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

    private static readonly Dictionary<string, (string PlanName, int BranchLimit, int UserLimit, decimal MonthlyPriceInr, string[] EnabledModules)> PlanCatalog =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["single-outlet"] = ("Single Outlet", 1, 15, 2499m, new[] { "Dine-In POS", "Takeaway", "Kitchen KOT", "QR Self-Service" }),
            ["growth-multi"] = ("Growth Multi-Branch", 5, 60, 4999m, new[] { "Multi-Branch POS", "KOT", "QR Menus", "Centralized Reports" }),
            ["enterprise"] = ("Enterprise Chain", 9999, 9999, 0m, new[] { "Multi-Brand", "Custom RBAC", "Audit Logs", "Priority SLA" }),
        };

    private const decimal MaxCustomPricingAmountInr = 9999999999.99m;

    public SuperAdminController(
        AppDbContext context,
        SpService? spService = null,
        IConfiguration? configuration = null,
        IHostEnvironment? hostEnvironment = null,
        IRealtimeSyncService? realtimeSync = null)
    {
        _context = context;
        _spService = spService;
        _configuration = configuration;
        _hostEnvironment = hostEnvironment;
        _realtimeSync = realtimeSync;
    }

    private bool UseStoredProcedures => _context.Database.IsRelational() && _spService != null;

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
        public long? CustomPricingQuoteId { get; set; }
    }

    public sealed class SupportNoteDto
    {
        public string? Note { get; set; }
    }

    public sealed class DemoRequestStatusDto
    {
        public string? Status { get; set; }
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

        _context.TenantSubscriptions.Add(new TenantSubscription
        {
            OrganizationId = org.OrganizationId,
            PlanKey = "single-outlet",
            PlanName = "Single Outlet",
            Status = "Trial",
            TrialStatus = "ActiveTrial",
            BranchLimit = 1,
            UserLimit = 15,
            MonthlyPriceInr = 2499m,
            CurrentPeriodStart = now,
            CurrentPeriodEnd = now.AddDays(14),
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

                _context.TenantSubscriptions.Add(new TenantSubscription
                {
                    OrganizationId = org.OrganizationId,
                    PlanKey = "single-outlet",
                    PlanName = "Single Outlet",
                    Status = "Trial",
                    TrialStatus = "ActiveTrial",
                    BranchLimit = 1,
                    UserLimit = 15,
                    MonthlyPriceInr = 2499m,
                    CurrentPeriodStart = now,
                    CurrentPeriodEnd = now.AddDays(14),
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
        await _context.SaveChangesAsync();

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
    // 6. SUBSCRIPTION MANAGEMENT
    // ============================================================

    [HttpGet("subscriptions")]

    public async Task<IActionResult> GetSubscriptions()
    {
        if (UseStoredProcedures)
        {
            var spItems = await _spService!.ExecuteQueryAsync("sp_saas_GetSubscriptions", reader => new
            {
                id = ReadInt64(reader, "id"),
                organizationId = ReadInt64(reader, "organization_id"),
                organizationName = ReadString(reader, "organization_name"),
                planKey = ReadString(reader, "plan_key"),
                planName = ReadString(reader, "plan_name"),
                status = ReadString(reader, "status"),
                trialStatus = ReadString(reader, "trial_status"),
                expiresAt = ReadString(reader, "expires_at"),
                branchLimit = ReadInt32(reader, "branch_limit"),
                userLimit = ReadInt32(reader, "user_limit"),
                monthlyPriceInr = ReadDecimal(reader, "monthly_price_inr")
            });
            return Ok(new { success = true, data = spItems });
        }

        var subs = await _context.TenantSubscriptions
            .AsNoTracking()
            .Include(s => s.Organization)
            .OrderByDescending(s => s.UpdatedAt)
            .ToListAsync();

        var items = subs.Select(s => new
        {
            id = s.TenantSubscriptionId,
            organizationId = s.OrganizationId,
            organizationName = s.Organization?.Name ?? $"Org #{s.OrganizationId}",
            planKey = s.PlanKey,
            planName = s.PlanName,
            status = s.Status,
            trialStatus = s.TrialStatus,
            expiresAt = s.CurrentPeriodEnd.ToString("yyyy-MM-dd"),
            branchLimit = s.BranchLimit,
            userLimit = s.UserLimit,
            monthlyPriceInr = s.MonthlyPriceInr
        });

        return Ok(new { success = true, data = items });
    }

    public sealed class SubscriptionPlanDto
    {
        public string? PlanKey { get; set; }
        public string? Name { get; set; }
        public string? Description { get; set; }
        public decimal MonthlyPriceInr { get; set; }
        public decimal AnnualPriceInr { get; set; }
        public string? Currency { get; set; }
        public int BranchLimit { get; set; } = 1;
        public int UserLimit { get; set; } = 15;
        public List<string>? Features { get; set; }
        public int TrialDays { get; set; } = 14;
        public string? Status { get; set; }
    }

    public sealed class PlanStatusDto
    {
        public string? Status { get; set; }
    }

    public sealed class CustomPricingDto
    {
        public long OrganizationId { get; set; }
        public string? PlanKey { get; set; }
        public decimal MonthlyPriceInr { get; set; }
        public decimal AnnualPriceInr { get; set; }
        public int BranchLimit { get; set; } = 1;
        public int UserLimit { get; set; } = 15;
        public List<string>? Features { get; set; }
        public string? InternalNotes { get; set; }
        public string? Status { get; set; }
    }

    private static string? ValidateCustomPricing(CustomPricingDto dto)
    {
        if (dto.MonthlyPriceInr < 0 || dto.MonthlyPriceInr > MaxCustomPricingAmountInr)
            return "Monthly price must be between 0 and 9,999,999,999.99 INR.";
        if (dto.AnnualPriceInr < 0 || dto.AnnualPriceInr > MaxCustomPricingAmountInr)
            return "Annual price must be between 0 and 9,999,999,999.99 INR.";
        if (decimal.Round(dto.MonthlyPriceInr, 2) != dto.MonthlyPriceInr ||
            decimal.Round(dto.AnnualPriceInr, 2) != dto.AnnualPriceInr)
            return "Prices may have no more than two decimal places.";
        if (dto.BranchLimit < 1 || dto.UserLimit < 1)
            return "Branch and user limits must be at least 1.";
        if (!string.IsNullOrWhiteSpace(dto.PlanKey) && dto.PlanKey.Trim().Length > 60)
            return "Plan key must be 60 characters or fewer.";
        if (dto.InternalNotes?.Length > 500)
            return "Internal notes must be 500 characters or fewer.";
        if (dto.Features is { Count: > 100 })
            return "No more than 100 enabled modules are allowed.";
        if (dto.Features != null && dto.Features.Any(feature =>
                string.IsNullOrWhiteSpace(feature) || feature.Trim().Length > 100))
            return "Enabled modules must have names between 1 and 100 characters.";
        if (dto.Features != null && dto.Features
                .Select(feature => feature.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Count() != dto.Features.Count)
            return "Enabled modules cannot contain duplicate names.";
        if (!string.IsNullOrWhiteSpace(dto.Status) &&
            !string.Equals(dto.Status.Trim(), "Active", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(dto.Status.Trim(), "Inactive", StringComparison.OrdinalIgnoreCase))
            return "Status must be Active or Inactive.";
        return null;
    }

    [HttpGet("plans")]
    public async Task<IActionResult> GetPlans()
    {
        var plans = await _context.SubscriptionPlans
            .AsNoTracking()
            .OrderBy(p => p.MonthlyPriceInr)
            .ToListAsync();

        var items = plans.Select(p => new
        {
            id = p.SubscriptionPlanId,
            planKey = p.PlanKey,
            name = p.Name,
            description = p.Description,
            monthlyPriceInr = p.MonthlyPriceInr,
            annualPriceInr = p.AnnualPriceInr,
            currency = p.Currency,
            branchLimit = p.BranchLimit,
            userLimit = p.UserLimit,
            features = string.IsNullOrWhiteSpace(p.EnabledModulesJson)
                ? Array.Empty<string>()
                : System.Text.Json.JsonSerializer.Deserialize<string[]>(p.EnabledModulesJson) ?? Array.Empty<string>(),
            trialDays = p.TrialDays,
            status = p.Status,
            createdAt = p.CreatedAt,
            updatedAt = p.UpdatedAt
        });

        return Ok(new { success = true, data = items });
    }

    [HttpGet("plans/{id:long}")]
    public async Task<IActionResult> GetPlan(long id)
    {
        var p = await _context.SubscriptionPlans.AsNoTracking().FirstOrDefaultAsync(x => x.SubscriptionPlanId == id);
        if (p == null) return NotFound(new { success = false, message = "Plan not found." });

        return Ok(new
        {
            success = true,
            data = new
            {
                id = p.SubscriptionPlanId,
                planKey = p.PlanKey,
                name = p.Name,
                description = p.Description,
                monthlyPriceInr = p.MonthlyPriceInr,
                annualPriceInr = p.AnnualPriceInr,
                currency = p.Currency,
                branchLimit = p.BranchLimit,
                userLimit = p.UserLimit,
                features = string.IsNullOrWhiteSpace(p.EnabledModulesJson)
                    ? Array.Empty<string>()
                    : System.Text.Json.JsonSerializer.Deserialize<string[]>(p.EnabledModulesJson) ?? Array.Empty<string>(),
                trialDays = p.TrialDays,
                status = p.Status,
                createdAt = p.CreatedAt,
                updatedAt = p.UpdatedAt
            }
        });
    }

    [HttpPost("plans")]
    public async Task<IActionResult> CreatePlan([FromBody] SubscriptionPlanDto? dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(new { success = false, message = "Plan name is required." });
        if (dto.MonthlyPriceInr < 0 || dto.AnnualPriceInr < 0)
            return BadRequest(new { success = false, message = "Prices cannot be negative." });

        var key = string.IsNullOrWhiteSpace(dto.PlanKey)
            ? dto.Name.Trim().ToLowerInvariant().Replace(" ", "-")
            : dto.PlanKey.Trim().ToLowerInvariant();

        if (await _context.SubscriptionPlans.AnyAsync(p => p.PlanKey == key))
            return Conflict(new { success = false, message = $"Plan key '{key}' already exists." });

        var now = DateTime.UtcNow;
        var plan = new SubscriptionPlan
        {
            PlanKey = key,
            Name = dto.Name.Trim(),
            Description = dto.Description?.Trim() ?? "",
            MonthlyPriceInr = dto.MonthlyPriceInr,
            AnnualPriceInr = dto.AnnualPriceInr > 0 ? dto.AnnualPriceInr : Math.Round(dto.MonthlyPriceInr * 12 * 0.8m, 2),
            Currency = string.IsNullOrWhiteSpace(dto.Currency) ? "INR" : dto.Currency.Trim().ToUpperInvariant(),
            BranchLimit = Math.Max(1, dto.BranchLimit),
            UserLimit = Math.Max(1, dto.UserLimit),
            EnabledModulesJson = System.Text.Json.JsonSerializer.Serialize(dto.Features ?? new List<string>()),
            TrialDays = Math.Max(0, dto.TrialDays),
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim(),
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.SubscriptionPlans.Add(plan);
        await _context.SaveChangesAsync();
        await RecordAuditAsync("CREATE", "subscription_plans", plan.SubscriptionPlanId, $"Created plan {plan.Name} ({plan.PlanKey})");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = plan.SubscriptionPlanId, planKey = plan.PlanKey, name = plan.Name } });
    }

    [HttpPut("plans/{id:long}")]
    public async Task<IActionResult> UpdatePlan(long id, [FromBody] SubscriptionPlanDto? dto)
    {
        var plan = await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.SubscriptionPlanId == id);
        if (plan == null) return NotFound(new { success = false, message = "Plan not found." });
        if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(new { success = false, message = "Plan name is required." });
        if (dto.MonthlyPriceInr < 0 || dto.AnnualPriceInr < 0)
            return BadRequest(new { success = false, message = "Prices cannot be negative." });

        plan.Name = dto.Name.Trim();
        plan.Description = dto.Description?.Trim() ?? plan.Description;
        plan.MonthlyPriceInr = dto.MonthlyPriceInr;
        plan.AnnualPriceInr = dto.AnnualPriceInr;
        plan.Currency = string.IsNullOrWhiteSpace(dto.Currency) ? plan.Currency : dto.Currency.Trim().ToUpperInvariant();
        plan.BranchLimit = Math.Max(1, dto.BranchLimit);
        plan.UserLimit = Math.Max(1, dto.UserLimit);
        if (dto.Features != null)
            plan.EnabledModulesJson = System.Text.Json.JsonSerializer.Serialize(dto.Features);
        plan.TrialDays = Math.Max(0, dto.TrialDays);
        if (!string.IsNullOrWhiteSpace(dto.Status))
            plan.Status = dto.Status.Trim();
        plan.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "subscription_plans", plan.SubscriptionPlanId, $"Updated plan {plan.Name}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = plan.SubscriptionPlanId, planKey = plan.PlanKey, name = plan.Name } });
    }

    [HttpPatch("plans/{id:long}/status")]
    public async Task<IActionResult> SetPlanStatus(long id, [FromBody] PlanStatusDto? dto)
    {
        var plan = await _context.SubscriptionPlans.FirstOrDefaultAsync(p => p.SubscriptionPlanId == id);
        if (plan == null) return NotFound(new { success = false, message = "Plan not found." });

        var nextStatus = dto?.Status?.Trim();
        if (nextStatus != "Active" && nextStatus != "Inactive" && nextStatus != "Archived")
            return BadRequest(new { success = false, message = "Status must be Active, Inactive, or Archived." });

        plan.Status = nextStatus;
        plan.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "subscription_plans", plan.SubscriptionPlanId, $"Set plan {plan.Name} status to {nextStatus}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = plan.SubscriptionPlanId, status = plan.Status } });
    }

    [HttpGet("custom-pricing")]
    public async Task<IActionResult> GetCustomPricing()
    {
        var quotes = await _context.CustomPricingQuotes
            .AsNoTracking()
            .Include(q => q.Organization)
            .OrderByDescending(q => q.UpdatedAt)
            .ToListAsync();

        var items = quotes.Select(q => new
        {
            id = q.CustomPricingQuoteId,
            organizationId = q.OrganizationId,
            organizationName = q.Organization?.Name ?? $"Org #{q.OrganizationId}",
            planKey = q.PlanKey,
            monthlyPriceInr = q.MonthlyPriceInr,
            annualPriceInr = q.AnnualPriceInr,
            branchLimit = q.BranchLimit,
            userLimit = q.UserLimit,
            features = string.IsNullOrWhiteSpace(q.EnabledModulesJson)
                ? Array.Empty<string>()
                : System.Text.Json.JsonSerializer.Deserialize<string[]>(q.EnabledModulesJson) ?? Array.Empty<string>(),
            internalNotes = q.InternalNotes,
            status = q.Status,
            updatedAt = q.UpdatedAt
        });

        return Ok(new { success = true, data = items });
    }

    [HttpPost("custom-pricing")]
    public async Task<IActionResult> SaveCustomPricing([FromBody] CustomPricingDto? dto)
    {
        if (dto == null || dto.OrganizationId <= 0)
            return BadRequest(new { success = false, message = "Valid OrganizationId is required." });
        var validationError = ValidateCustomPricing(dto);
        if (validationError != null)
            return BadRequest(new { success = false, message = validationError });

        var orgExists = await _context.Organizations.AnyAsync(o => o.OrganizationId == dto.OrganizationId && o.DeletedAt == null);
        if (!orgExists) return NotFound(new { success = false, message = "Organization not found." });

        var annualPrice = dto.AnnualPriceInr > 0
            ? dto.AnnualPriceInr
            : Math.Round(dto.MonthlyPriceInr * 12, 2);
        if (annualPrice > MaxCustomPricingAmountInr)
            return BadRequest(new { success = false, message = "Calculated annual price exceeds the supported maximum." });

        var now = DateTime.UtcNow;
        var quote = new CustomPricingQuote
        {
            OrganizationId = dto.OrganizationId,
            PlanKey = string.IsNullOrWhiteSpace(dto.PlanKey) ? "custom" : dto.PlanKey.Trim(),
            MonthlyPriceInr = dto.MonthlyPriceInr,
            AnnualPriceInr = annualPrice,
            BranchLimit = dto.BranchLimit,
            UserLimit = dto.UserLimit,
            EnabledModulesJson = System.Text.Json.JsonSerializer.Serialize(dto.Features?.Select(feature => feature.Trim()).ToList() ?? new List<string>()),
            InternalNotes = dto.InternalNotes?.Trim() ?? "",
            Status = string.IsNullOrWhiteSpace(dto.Status)
                ? "Active"
                : string.Equals(dto.Status.Trim(), "Active", StringComparison.OrdinalIgnoreCase) ? "Active" : "Inactive",
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.CustomPricingQuotes.Add(quote);
        await _context.SaveChangesAsync();
        await RecordAuditAsync("CREATE", "custom_pricing_quotes", quote.CustomPricingQuoteId, $"Saved custom pricing ₹{quote.MonthlyPriceInr}/mo for Org #{quote.OrganizationId}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = quote.CustomPricingQuoteId, organizationId = quote.OrganizationId, monthlyPriceInr = quote.MonthlyPriceInr } });
    }

    [HttpPut("custom-pricing/{id:long}")]
    public async Task<IActionResult> UpdateCustomPricing(long id, [FromBody] CustomPricingDto? dto)
    {
        if (id <= 0) return NotFound(new { success = false, message = "Custom pricing quote not found." });
        var quote = await _context.CustomPricingQuotes.FirstOrDefaultAsync(q => q.CustomPricingQuoteId == id);
        if (quote == null) return NotFound(new { success = false, message = "Custom pricing quote not found." });
        if (dto == null) return BadRequest(new { success = false, message = "Request body is required." });
        var validationError = ValidateCustomPricing(dto);
        if (validationError != null)
            return BadRequest(new { success = false, message = validationError });

        var annualPrice = dto.AnnualPriceInr > 0
            ? dto.AnnualPriceInr
            : Math.Round(dto.MonthlyPriceInr * 12, 2);
        if (annualPrice > MaxCustomPricingAmountInr)
            return BadRequest(new { success = false, message = "Calculated annual price exceeds the supported maximum." });

        quote.MonthlyPriceInr = dto.MonthlyPriceInr;
        quote.AnnualPriceInr = annualPrice;
        quote.BranchLimit = dto.BranchLimit;
        quote.UserLimit = dto.UserLimit;
        if (dto.Features != null)
            quote.EnabledModulesJson = System.Text.Json.JsonSerializer.Serialize(dto.Features.Select(feature => feature.Trim()).ToList());
        if (dto.InternalNotes != null)
            quote.InternalNotes = dto.InternalNotes.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Status))
            quote.Status = string.Equals(dto.Status.Trim(), "Active", StringComparison.OrdinalIgnoreCase) ? "Active" : "Inactive";
        quote.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "custom_pricing_quotes", quote.CustomPricingQuoteId, $"Updated custom pricing ₹{quote.MonthlyPriceInr}/mo for Org #{quote.OrganizationId}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = quote.CustomPricingQuoteId, organizationId = quote.OrganizationId, monthlyPriceInr = quote.MonthlyPriceInr, status = quote.Status } });
    }

    [HttpPatch("custom-pricing/{id:long}/status")]
    public async Task<IActionResult> SetCustomPricingStatus(long id, [FromBody] PlanStatusDto? dto)
    {
        if (id <= 0) return NotFound(new { success = false, message = "Custom pricing quote not found." });
        var quote = await _context.CustomPricingQuotes.FirstOrDefaultAsync(q => q.CustomPricingQuoteId == id);
        if (quote == null) return NotFound(new { success = false, message = "Custom pricing quote not found." });

        var nextStatus = dto?.Status?.Trim();
        if (!string.Equals(nextStatus, "Active", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(nextStatus, "Inactive", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { success = false, message = "Status must be Active or Inactive." });

        quote.Status = string.Equals(nextStatus, "Active", StringComparison.OrdinalIgnoreCase) ? "Active" : "Inactive";
        quote.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "custom_pricing_quotes", quote.CustomPricingQuoteId, $"Set custom pricing #{quote.CustomPricingQuoteId} status to {quote.Status}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = quote.CustomPricingQuoteId, status = quote.Status } });
    }

    public sealed class RevokeSessionDto
    {
        public string? Reason { get; set; }
    }

    [HttpGet("sessions")]
    public async Task<IActionResult> GetSessions([FromQuery] string? status = "all", [FromQuery] string? search = null, [FromQuery] int page = 1, [FromQuery] int pageSize = 25)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var now = DateTime.UtcNow;

        var query = _context.UserSessions
            .AsNoTracking()
            .Include(s => s.User)
            .AsQueryable();

        var st = (status ?? "all").Trim().ToLowerInvariant();
        if (st == "active") query = query.Where(s => s.RevokedAt == null && s.ExpiresAt > now);
        else if (st == "expired") query = query.Where(s => s.RevokedAt == null && s.ExpiresAt <= now);
        else if (st == "revoked") query = query.Where(s => s.RevokedAt != null);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim().ToLowerInvariant();
            query = query.Where(s =>
                (s.User != null && ((s.User.UserName != null && s.User.UserName.ToLower().Contains(q)) ||
                                    (s.User.Email != null && s.User.Email.ToLower().Contains(q)))) ||
                (s.RoleName != null && s.RoleName.ToLower().Contains(q)));
        }

        var total = await query.CountAsync();
        var rows = await query
            .OrderByDescending(s => s.IssuedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var items = rows.Select(s => new
        {
            id = s.UserSessionId,
            userId = s.UserId,
            username = s.User?.UserName ?? $"User #{s.UserId}",
            email = s.User?.Email ?? "",
            role = s.RoleName,
            organizationId = s.OrganizationId,
            restaurantId = s.RestaurantId,
            branchId = s.BranchId,
            issuedAt = s.IssuedAt,
            expiresAt = s.ExpiresAt,
            revokedAt = s.RevokedAt,
            revocationReason = s.RevocationReason,
            status = s.RevokedAt != null ? "Revoked" : (s.ExpiresAt <= now ? "Expired" : "Active")
        });

        return Ok(new { success = true, data = new { items, total, page, pageSize } });
    }

    [HttpGet("sessions/{id:long}")]
    public async Task<IActionResult> GetSession(long id)
    {
        var s = await _context.UserSessions.AsNoTracking().Include(x => x.User).FirstOrDefaultAsync(x => x.UserSessionId == id);
        if (s == null) return NotFound(new { success = false, message = "Session not found." });
        var now = DateTime.UtcNow;

        return Ok(new
        {
            success = true,
            data = new
            {
                id = s.UserSessionId,
                userId = s.UserId,
                username = s.User?.UserName ?? $"User #{s.UserId}",
                email = s.User?.Email ?? "",
                role = s.RoleName,
                organizationId = s.OrganizationId,
                restaurantId = s.RestaurantId,
                branchId = s.BranchId,
                issuedAt = s.IssuedAt,
                expiresAt = s.ExpiresAt,
                revokedAt = s.RevokedAt,
                revocationReason = s.RevocationReason,
                status = s.RevokedAt != null ? "Revoked" : (s.ExpiresAt <= now ? "Expired" : "Active")
            }
        });
    }

    [HttpPost("sessions/{id:long}/revoke")]
    public async Task<IActionResult> RevokeSession(long id, [FromBody] RevokeSessionDto? dto)
    {
        var s = await _context.UserSessions.FirstOrDefaultAsync(x => x.UserSessionId == id);
        if (s == null) return NotFound(new { success = false, message = "Session not found." });
        if (s.RevokedAt != null) return Ok(new { success = true, data = new { id = s.UserSessionId, status = "Revoked" } });

        long? actorId = long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub"), out var aid) ? aid : null;
        s.RevokedAt = DateTime.UtcNow;
        s.RevokedByUserId = actorId;
        s.RevocationReason = string.IsNullOrWhiteSpace(dto?.Reason) ? "Revoked by PlatformSuperAdmin" : dto.Reason.Trim();

        await _context.SaveChangesAsync();
        await RecordAuditAsync("REVOKE", "user_sessions", s.UserSessionId, $"Revoked session #{s.UserSessionId} for User #{s.UserId}: {s.RevocationReason}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = s.UserSessionId, status = "Revoked", revokedAt = s.RevokedAt } });
    }

    [HttpPost("users/{userId:long}/revoke-sessions")]
    public async Task<IActionResult> RevokeUserSessions(long userId, [FromBody] RevokeSessionDto? dto)
    {
        var activeSessions = await _context.UserSessions
            .Where(s => s.UserId == userId && s.RevokedAt == null)
            .ToListAsync();

        long? actorId = long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub"), out var aid) ? aid : null;
        var now = DateTime.UtcNow;
        var reason = string.IsNullOrWhiteSpace(dto?.Reason) ? "All user sessions revoked by PlatformSuperAdmin" : dto.Reason.Trim();

        foreach (var s in activeSessions)
        {
            s.RevokedAt = now;
            s.RevokedByUserId = actorId;
            s.RevocationReason = reason;
        }

        await _context.SaveChangesAsync();
        await RecordAuditAsync("REVOKE_ALL", "user_sessions", userId, $"Revoked {activeSessions.Count} active session(s) for User #{userId}: {reason}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { userId, revokedCount = activeSessions.Count } });
    }

    public sealed class BrandDto
    {
        public long OrganizationId { get; set; }
        public string? Name { get; set; }
        public string? BrandKey { get; set; }
        public string? Description { get; set; }
        public string? LogoUrl { get; set; }
        public string? Status { get; set; }
    }

    [HttpGet("brands")]
    public async Task<IActionResult> GetBrands([FromQuery] string? search = null, [FromQuery] string? status = "all", [FromQuery] long? organizationId = null)
    {
        var query = _context.Brands
            .AsNoTracking()
            .Include(b => b.Organization)
            .AsQueryable();

        if (organizationId.HasValue && organizationId.Value > 0)
            query = query.Where(b => b.OrganizationId == organizationId.Value);

        var st = (status ?? "all").Trim();
        if (!string.Equals(st, "all", StringComparison.OrdinalIgnoreCase))
            query = query.Where(b => b.Status == st);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim().ToLowerInvariant();
            query = query.Where(b =>
                b.Name.ToLower().Contains(q) ||
                b.BrandKey.ToLower().Contains(q) ||
                (b.Organization != null && b.Organization.Name.ToLower().Contains(q)));
        }

        var rows = await query.OrderBy(b => b.Name).ToListAsync();
        var items = rows.Select(b => new
        {
            id = b.BrandId,
            organizationId = b.OrganizationId,
            organizationName = b.Organization?.Name ?? $"Org #{b.OrganizationId}",
            name = b.Name,
            brandKey = b.BrandKey,
            description = b.Description,
            logoUrl = b.LogoUrl,
            status = b.Status,
            createdAt = b.CreatedAt,
            updatedAt = b.UpdatedAt
        });

        return Ok(new { success = true, data = items });
    }

    [HttpGet("brands/{id:long}")]
    public async Task<IActionResult> GetBrand(long id)
    {
        var b = await _context.Brands.AsNoTracking().Include(x => x.Organization).FirstOrDefaultAsync(x => x.BrandId == id);
        if (b == null) return NotFound(new { success = false, message = "Brand not found." });

        return Ok(new
        {
            success = true,
            data = new
            {
                id = b.BrandId,
                organizationId = b.OrganizationId,
                organizationName = b.Organization?.Name ?? $"Org #{b.OrganizationId}",
                name = b.Name,
                brandKey = b.BrandKey,
                description = b.Description,
                logoUrl = b.LogoUrl,
                status = b.Status,
                createdAt = b.CreatedAt,
                updatedAt = b.UpdatedAt
            }
        });
    }

    [HttpPost("brands")]
    public async Task<IActionResult> CreateBrand([FromBody] BrandDto? dto)
    {
        if (dto == null || dto.OrganizationId <= 0 || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(new { success = false, message = "OrganizationId and Name are required." });

        var orgExists = await _context.Organizations.AnyAsync(o => o.OrganizationId == dto.OrganizationId);
        if (!orgExists) return BadRequest(new { success = false, message = "Associated organization not found." });

        var key = string.IsNullOrWhiteSpace(dto.BrandKey)
            ? dto.Name.Trim().ToLowerInvariant().Replace(" ", "-")
            : dto.BrandKey.Trim().ToLowerInvariant();

        if (await _context.Brands.AnyAsync(b => b.BrandKey == key))
            return Conflict(new { success = false, message = $"Brand key '{key}' already exists." });

        var now = DateTime.UtcNow;
        var brand = new Brand
        {
            OrganizationId = dto.OrganizationId,
            Name = dto.Name.Trim(),
            BrandKey = key,
            Description = dto.Description?.Trim() ?? "",
            LogoUrl = string.IsNullOrWhiteSpace(dto.LogoUrl) ? null : dto.LogoUrl.Trim(),
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim(),
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.Brands.Add(brand);
        await _context.SaveChangesAsync();
        await RecordAuditAsync("CREATE", "brands", brand.BrandId, $"Created brand {brand.Name} ({brand.BrandKey}) for Org #{brand.OrganizationId}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = brand.BrandId, brandKey = brand.BrandKey, name = brand.Name, organizationId = brand.OrganizationId } });
    }

    [HttpPut("brands/{id:long}")]
    public async Task<IActionResult> UpdateBrand(long id, [FromBody] BrandDto? dto)
    {
        var brand = await _context.Brands.FirstOrDefaultAsync(b => b.BrandId == id);
        if (brand == null) return NotFound(new { success = false, message = "Brand not found." });
        if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(new { success = false, message = "Brand name is required." });

        if (!string.IsNullOrWhiteSpace(dto.BrandKey))
        {
            var nextKey = dto.BrandKey.Trim().ToLowerInvariant();
            if (nextKey != brand.BrandKey && await _context.Brands.AnyAsync(b => b.BrandKey == nextKey && b.BrandId != id))
                return Conflict(new { success = false, message = $"Brand key '{nextKey}' already exists." });
            brand.BrandKey = nextKey;
        }

        brand.Name = dto.Name.Trim();
        brand.Description = dto.Description?.Trim() ?? brand.Description;
        brand.LogoUrl = string.IsNullOrWhiteSpace(dto.LogoUrl) ? null : dto.LogoUrl.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Status))
            brand.Status = dto.Status.Trim();
        brand.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "brands", brand.BrandId, $"Updated brand {brand.Name}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = brand.BrandId, brandKey = brand.BrandKey, name = brand.Name } });
    }

    [HttpPatch("brands/{id:long}/status")]
    public async Task<IActionResult> SetBrandStatus(long id, [FromBody] PlanStatusDto? dto)
    {
        var brand = await _context.Brands.FirstOrDefaultAsync(b => b.BrandId == id);
        if (brand == null) return NotFound(new { success = false, message = "Brand not found." });

        var nextStatus = dto?.Status?.Trim();
        if (nextStatus != "Active" && nextStatus != "Inactive")
            return BadRequest(new { success = false, message = "Status must be Active or Inactive." });

        brand.Status = nextStatus;
        brand.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "brands", brand.BrandId, $"Set brand {brand.Name} status to {nextStatus}");
        await _context.SaveChangesAsync();

        return Ok(new { success = true, data = new { id = brand.BrandId, status = brand.Status } });
    }

    [HttpPut("subscriptions/{id:long}")]

    public async Task<IActionResult> UpdateSubscription(long id, [FromBody] SubscriptionUpdateDto? dto)
    {
        if (dto == null)
            return BadRequest(new { success = false, message = "A subscription plan or custom quote is required." });
        if (dto.CustomPricingQuoteId.HasValue && !string.IsNullOrWhiteSpace(dto.PlanId))
            return BadRequest(new { success = false, message = "Assign either a standard plan or a custom quote, not both." });

        var sub = await _context.TenantSubscriptions
            .Include(s => s.Organization)
            .FirstOrDefaultAsync(s => s.TenantSubscriptionId == id);

        if (sub == null)
            return NotFound(new { success = false, message = "Subscription record not found." });

        string planId;
        string planName;
        int branchLimit;
        int userLimit;
        decimal monthlyPriceInr;
        string? enabledModulesJson;
        string auditSummary;

        if (dto.CustomPricingQuoteId.HasValue)
        {
            if (dto.CustomPricingQuoteId.Value <= 0)
                return NotFound(new { success = false, message = "Custom pricing quote not found." });

            var quote = await _context.CustomPricingQuotes
                .FirstOrDefaultAsync(q => q.CustomPricingQuoteId == dto.CustomPricingQuoteId.Value);
            if (quote == null || quote.OrganizationId != sub.OrganizationId)
                return NotFound(new { success = false, message = "Custom pricing quote not found for this organization." });
            if (!string.Equals(quote.Status, "Active", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { success = false, message = "Inactive custom pricing quotes cannot be assigned." });

            planId = quote.PlanKey;
            planName = "Custom Pricing";
            branchLimit = quote.BranchLimit;
            userLimit = quote.UserLimit;
            monthlyPriceInr = quote.MonthlyPriceInr;
            enabledModulesJson = quote.EnabledModulesJson ?? "[]";
            auditSummary = $"Assigned custom pricing quote #{quote.CustomPricingQuoteId} to Org={sub.OrganizationId}";
        }
        else
        {
            planId = (dto.PlanId ?? string.Empty).Trim().ToLowerInvariant();
            var persistedPlan = await _context.SubscriptionPlans
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.PlanKey == planId);
            if (persistedPlan != null)
            {
                if (!string.Equals(persistedPlan.Status, "Active", StringComparison.OrdinalIgnoreCase))
                    return BadRequest(new { success = false, message = "Inactive subscription plans cannot be assigned." });
                planName = persistedPlan.Name;
                branchLimit = persistedPlan.BranchLimit;
                userLimit = persistedPlan.UserLimit;
                monthlyPriceInr = persistedPlan.MonthlyPriceInr;
                enabledModulesJson = persistedPlan.EnabledModulesJson ?? "[]";
            }
            else if (PlanCatalog.TryGetValue(planId, out var plan))
            {
                planName = plan.PlanName;
                branchLimit = plan.BranchLimit;
                userLimit = plan.UserLimit;
                monthlyPriceInr = plan.MonthlyPriceInr;
                enabledModulesJson = System.Text.Json.JsonSerializer.Serialize(plan.EnabledModules);
            }
            else
            {
                return BadRequest(new { success = false, message = "Invalid subscription planId." });
            }
            auditSummary = $"Updated plan to {planName} for Org={sub.OrganizationId}";
        }

        DateTime now = DateTime.UtcNow;
        sub.PlanKey = planId;
        sub.PlanName = planName;
        sub.BranchLimit = branchLimit;
        sub.UserLimit = userLimit;
        sub.MonthlyPriceInr = monthlyPriceInr;
        sub.EnabledModulesJson = enabledModulesJson;
        sub.Status = "Active";
        sub.TrialStatus = "Converted";
        sub.CurrentPeriodStart = now;
        sub.CurrentPeriodEnd = now.AddMonths(1);
        sub.UpdatedAt = now;

        await _context.SaveChangesAsync();
        await RecordAuditAsync("UPDATE", "tenant_subscriptions", sub.TenantSubscriptionId, auditSummary);
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                id = sub.TenantSubscriptionId,
                organizationId = sub.OrganizationId,
                planKey = sub.PlanKey,
                planName = sub.PlanName,
                status = sub.Status,
                branchLimit = sub.BranchLimit,
                userLimit = sub.UserLimit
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
}

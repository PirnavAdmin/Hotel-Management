using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HMS.Services;

public class RestaurantSettingsService
{
    private readonly AppDbContext _context;
    private readonly SpService _spService;
    private readonly ILogger<RestaurantSettingsService> _logger;

    public RestaurantSettingsService(AppDbContext context, SpService spService, ILogger<RestaurantSettingsService> logger)
    {
        _context = context;
        _spService = spService;
        _logger = logger;
    }

    public static string NormalizeRestaurantKey(string restaurantId)
    {
        if (string.IsNullOrWhiteSpace(restaurantId))
        {
            throw new ArgumentException("Tenant restaurant identifier is required.", nameof(restaurantId));
        }

        string trimmed = restaurantId.Trim();
        if (trimmed.StartsWith("restaurant_", StringComparison.OrdinalIgnoreCase))
        {
            trimmed = trimmed.Substring("restaurant_".Length);
        }

        return long.TryParse(trimmed, out long numericId) && numericId > 0
            ? $"restaurant_{numericId}"
            : restaurantId.Trim();
    }

    public async Task<RestaurantSettingsDto> GetSettingsAsync(
        string restaurantId,
        long? branchId = null,
        ResolvedWorkspaceScope? resolvedScope = null)
    {
        string targetKey = NormalizeRestaurantKey(restaurantId);
        _logger.LogInformation("Retrieving tenant-scoped settings for {RestaurantKey} (branch {BranchId}).", targetKey, branchId);

        // 1. When backed by MySQL/relational DB, execute tenant-scoped sp_get_restaurant_settings
        if (_context.Database.IsRelational())
        {
            try
            {
                var results = await _spService.ExecuteQueryAsync(
                    "sp_get_restaurant_settings",
                    MapFromReader,
                    new Dictionary<string, object?> { { "p_restaurant_id", targetKey } });

                if (results.Count > 0 &&
                    string.Equals(results[0].RestaurantId, targetKey, StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrWhiteSpace(results[0].RestaurantName))
                {
                    var dto = results[0];
                    dto.RestaurantId = targetKey;
                    dto.OrganizationId = resolvedScope?.OrganizationId;
                    dto.BranchId = branchId ?? resolvedScope?.BranchId;
                    dto.IsConfigured = true;
                    return dto;
                }
            }
            catch (Exception spEx)
            {
                _logger.LogWarning(spEx, "sp_get_restaurant_settings failed for {RestaurantKey}. Falling back to scoped EF query.", targetKey);
            }
        }

        // 2. Scoped EF Core lookup — strictly matching restaurant_id == targetKey (never Id == 1 or global fallback)
        var entity = await _context.RestaurantSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.RestaurantId == targetKey);

        if (entity != null && !string.IsNullOrWhiteSpace(entity.RestaurantName))
        {
            var dto = MapFromEntity(entity);
            dto.OrganizationId = resolvedScope?.OrganizationId;
            dto.BranchId = branchId ?? resolvedScope?.BranchId;
            dto.IsConfigured = true;
            return dto;
        }

        // 3. No restaurant_settings row exists yet: build safe tenant-specific defaults without leaking another tenant's data
        return await BuildDefaultTenantSettingsAsync(targetKey, branchId, resolvedScope);
    }

    public async Task<RestaurantSettingsDto> SaveSettingsAsync(
        RestaurantSettingsDto dto,
        string authorizedRestaurantKey,
        long authorizedBranchId,
        long? organizationId = null,
        string? updatedBy = null)
    {
        string targetKey = NormalizeRestaurantKey(authorizedRestaurantKey);
        dto.RestaurantId = targetKey;
        dto.OrganizationId = organizationId;
        dto.BranchId = authorizedBranchId > 0 ? authorizedBranchId : null;
        if (!string.IsNullOrWhiteSpace(updatedBy))
        {
            dto.UpdatedBy = updatedBy;
        }

        string? paymentQrsJson = SerializePaymentQrs(dto);

        // 1. Relational MySQL path: execute tenant- & branch-scoped stored procedure
        if (_context.Database.IsRelational())
        {
            try
            {
                var parameters = new Dictionary<string, object?>
                {
                    { "p_restaurant_id", targetKey },
                    { "p_branch_id", authorizedBranchId > 0 ? authorizedBranchId : (object?)DBNull.Value },
                    { "p_restaurant_name", dto.RestaurantName.Trim() },
                    { "p_tagline", dto.Tagline?.Trim() },
                    { "p_contact_number", (dto.ContactNumber ?? dto.Phone)?.Trim() },
                    { "p_address", dto.Address?.Trim() },
                    { "p_gstin", dto.Gstin?.Trim() },
                    { "p_restaurant_logo", dto.RestaurantLogo ?? dto.Logo },
                    { "p_food_gst_rate", dto.FoodGstRate },
                    { "p_service_charge_rate", dto.ServiceChargeRate },
                    { "p_service_charge_enabled", dto.ServiceChargeEnabled ? 1 : 0 },
                    { "p_rounding_mode", string.IsNullOrWhiteSpace(dto.RoundingMode) ? "nearest" : dto.RoundingMode },
                    { "p_currency", string.IsNullOrWhiteSpace(dto.Currency) ? "₹" : dto.Currency },
                    { "p_receipt_header", dto.ReceiptHeader?.Trim() },
                    { "p_receipt_footer", dto.ReceiptFooter?.Trim() },
                    { "p_selected_qr_id", dto.SelectedQrId },
                    { "p_payment_qrs", paymentQrsJson },
                    { "p_show_logo_on_receipt", dto.ShowLogoOnReceipt ? 1 : 0 },
                    { "p_show_address_on_receipt", dto.ShowAddressOnReceipt ? 1 : 0 },
                    { "p_show_gst_breakdown", dto.ShowGstBreakdown ? 1 : 0 },
                    { "p_low_stock_alerts_enabled", dto.LowStockAlertsEnabled ? 1 : 0 },
                    { "p_display_theme", string.IsNullOrWhiteSpace(dto.DisplayTheme) ? (dto.Theme ?? "royal-saffron") : dto.DisplayTheme },
                    { "p_accent_color", dto.AccentColor?.Trim() },
                    { "p_updated_by", dto.UpdatedBy?.Trim() }
                };

                var results = await _spService.ExecuteQueryAsync("sp_save_restaurant_settings", MapFromReader, parameters);
                if (results.Count > 0)
                {
                    var saved = results[0];
                    saved.RestaurantId = targetKey;
                    saved.OrganizationId = organizationId;
                    saved.BranchId = authorizedBranchId > 0 ? authorizedBranchId : null;
                    saved.IsConfigured = true;
                    return saved;
                }
            }
            catch (Exception spEx)
            {
                _logger.LogWarning(spEx, "sp_save_restaurant_settings failed for {RestaurantKey}; falling back to scoped EF Core write.", targetKey);
            }
        }

        // 2. Scoped EF Core write (non-relational test DB or fallback) — strictly matches targetKey only
        var entity = await _context.RestaurantSettings
            .FirstOrDefaultAsync(s => s.RestaurantId == targetKey);

        if (entity == null)
        {
            entity = new RestaurantSetting
            {
                RestaurantId = targetKey,
                CreatedAt = DateTime.UtcNow
            };
            _context.RestaurantSettings.Add(entity);
        }

        entity.RestaurantId = targetKey;
        entity.RestaurantName = dto.RestaurantName.Trim();
        entity.Tagline = dto.Tagline?.Trim();
        entity.ContactNumber = (dto.ContactNumber ?? dto.Phone)?.Trim();
        entity.Address = dto.Address?.Trim();
        entity.Gstin = dto.Gstin?.Trim();
        if ((dto.RestaurantLogo ?? dto.Logo) != null)
        {
            entity.RestaurantLogo = dto.RestaurantLogo ?? dto.Logo;
        }
        entity.FoodGstRate = dto.FoodGstRate;
        entity.ServiceChargeRate = dto.ServiceChargeRate;
        entity.ServiceChargeEnabled = dto.ServiceChargeEnabled;
        entity.RoundingMode = string.IsNullOrWhiteSpace(dto.RoundingMode) ? "nearest" : dto.RoundingMode;
        entity.Currency = string.IsNullOrWhiteSpace(dto.Currency) ? "₹" : dto.Currency;
        entity.ReceiptHeader = dto.ReceiptHeader?.Trim();
        entity.ReceiptFooter = dto.ReceiptFooter?.Trim();
        entity.SelectedQrId = dto.SelectedQrId;
        if (paymentQrsJson != null)
        {
            entity.PaymentQrs = paymentQrsJson;
        }
        entity.ShowLogoOnReceipt = dto.ShowLogoOnReceipt;
        entity.ShowAddressOnReceipt = dto.ShowAddressOnReceipt;
        entity.ShowGstBreakdown = dto.ShowGstBreakdown;
        entity.LowStockAlertsEnabled = dto.LowStockAlertsEnabled;
        entity.DisplayTheme = string.IsNullOrWhiteSpace(dto.DisplayTheme) ? (dto.Theme ?? "royal-saffron") : dto.DisplayTheme;
        if (!string.IsNullOrWhiteSpace(dto.AccentColor))
        {
            entity.AccentColor = dto.AccentColor.Trim();
        }
        if (!string.IsNullOrWhiteSpace(dto.UpdatedBy))
        {
            entity.UpdatedBy = dto.UpdatedBy.Trim();
        }
        entity.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        var resultDto = MapFromEntity(entity);
        resultDto.OrganizationId = organizationId;
        resultDto.BranchId = authorizedBranchId > 0 ? authorizedBranchId : null;
        resultDto.IsConfigured = true;
        return resultDto;
    }

    private async Task<RestaurantSettingsDto> BuildDefaultTenantSettingsAsync(
        string targetKey,
        long? branchId,
        ResolvedWorkspaceScope? scope)
    {
        string restaurantName = scope?.RestaurantName ?? string.Empty;
        string? tagline = scope?.RestaurantTagline;
        string? phone = scope?.BranchPhone;
        string? address = scope?.BranchAddress;
        string? gstin = scope?.EffectiveGstin;
        long? orgId = scope?.OrganizationId;
        long? resolvedBranchId = branchId ?? scope?.BranchId;

        if (string.IsNullOrWhiteSpace(restaurantName) &&
            WorkspaceContextService.TryParseRestaurantId(targetKey, out long? parsedRestId) &&
            parsedRestId.HasValue)
        {
            var rest = await _context.Restaurants
                .AsNoTracking()
                .Include(r => r.Organization)
                .Include(r => r.Branches)
                .FirstOrDefaultAsync(r => r.RestaurantId == parsedRestId.Value && r.DeletedAt == null);

            if (rest != null)
            {
                orgId ??= rest.OrganizationId;
                restaurantName = rest.Name;
                tagline ??= rest.BrandTagline;
                var branch = resolvedBranchId.HasValue && resolvedBranchId.Value > 0
                    ? rest.Branches.FirstOrDefault(b => b.BranchId == resolvedBranchId.Value)
                    : rest.Branches.FirstOrDefault(b => b.IsActive && b.DeletedAt == null);
                resolvedBranchId ??= branch?.BranchId;
                phone ??= branch?.Phone;
                address ??= branch?.Address;
                gstin ??= rest.Organization?.Gstin;
            }
        }

        string safeName = restaurantName ?? string.Empty;
        return new RestaurantSettingsDto
        {
            RestaurantId = targetKey,
            OrganizationId = orgId,
            BranchId = resolvedBranchId > 0 ? resolvedBranchId : null,
            IsConfigured = false,
            RestaurantName = safeName,
            Tagline = tagline,
            ContactNumber = phone,
            Address = address,
            Gstin = gstin,
            RestaurantLogo = null,
            FoodGstRate = 5.00m,
            ServiceChargeRate = 5.00m,
            ServiceChargeEnabled = false,
            RoundingMode = "nearest",
            Currency = "₹",
            ReceiptHeader = string.IsNullOrWhiteSpace(safeName) ? "Welcome!" : $"Welcome to {safeName}!",
            ReceiptFooter = "Thank you for dining with us. Visit again!",
            SelectedQrId = null,
            PaymentQrs = null,
            ShowLogoOnReceipt = false,
            ShowAddressOnReceipt = !string.IsNullOrWhiteSpace(address),
            ShowGstBreakdown = true,
            LowStockAlertsEnabled = true,
            DisplayTheme = "royal-saffron",
            AccentColor = null,
            CreatedAt = null,
            UpdatedAt = null
        };
    }

    private static string? SerializePaymentQrs(RestaurantSettingsDto dto)
    {
        if (dto.PaymentQrs == null)
        {
            return null;
        }

        string? json = dto.PaymentQrs is JsonElement je
            ? je.GetRawText()
            : dto.PaymentQrs as string ?? JsonSerializer.Serialize(dto.PaymentQrs);

        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                dto.PaymentQrs = doc.RootElement.Clone();
            }
            catch
            {
                dto.PaymentQrs = json;
            }
        }

        return json;
    }

    private static RestaurantSettingsDto MapFromEntity(RestaurantSetting entity)
    {
        var dto = new RestaurantSettingsDto
        {
            RestaurantId = entity.RestaurantId,
            IsConfigured = true,
            RestaurantName = entity.RestaurantName,
            Tagline = entity.Tagline,
            ContactNumber = entity.ContactNumber,
            Address = entity.Address,
            Gstin = entity.Gstin,
            RestaurantLogo = entity.RestaurantLogo,
            FoodGstRate = entity.FoodGstRate,
            ServiceChargeRate = entity.ServiceChargeRate,
            ServiceChargeEnabled = entity.ServiceChargeEnabled,
            RoundingMode = entity.RoundingMode,
            Currency = entity.Currency,
            ReceiptHeader = entity.ReceiptHeader,
            ReceiptFooter = entity.ReceiptFooter,
            SelectedQrId = entity.SelectedQrId,
            ShowLogoOnReceipt = entity.ShowLogoOnReceipt,
            ShowAddressOnReceipt = entity.ShowAddressOnReceipt,
            ShowGstBreakdown = entity.ShowGstBreakdown,
            LowStockAlertsEnabled = entity.LowStockAlertsEnabled,
            DisplayTheme = entity.DisplayTheme,
            AccentColor = entity.AccentColor,
            UpdatedBy = entity.UpdatedBy,
            CreatedAt = entity.CreatedAt,
            UpdatedAt = entity.UpdatedAt
        };

        if (!string.IsNullOrWhiteSpace(entity.PaymentQrs))
        {
            try
            {
                using var doc = JsonDocument.Parse(entity.PaymentQrs);
                dto.PaymentQrs = doc.RootElement.Clone();
            }
            catch
            {
                dto.PaymentQrs = entity.PaymentQrs;
            }
        }

        return dto;
    }

    private static RestaurantSettingsDto MapFromReader(DbDataReader reader)
    {
        var dto = new RestaurantSettingsDto
        {
            IsConfigured = true
        };

        for (int i = 0; i < reader.FieldCount; i++)
        {
            if (reader.IsDBNull(i)) continue;

            var colName = reader.GetName(i);
            if (string.Equals(colName, "restaurant_id", StringComparison.OrdinalIgnoreCase))
                dto.RestaurantId = reader.GetString(i);
            else if (string.Equals(colName, "restaurant_name", StringComparison.OrdinalIgnoreCase))
                dto.RestaurantName = reader.GetString(i);
            else if (string.Equals(colName, "tagline", StringComparison.OrdinalIgnoreCase))
                dto.Tagline = reader.GetString(i);
            else if (string.Equals(colName, "contact_number", StringComparison.OrdinalIgnoreCase))
                dto.ContactNumber = reader.GetString(i);
            else if (string.Equals(colName, "address", StringComparison.OrdinalIgnoreCase))
                dto.Address = reader.GetString(i);
            else if (string.Equals(colName, "gstin", StringComparison.OrdinalIgnoreCase))
                dto.Gstin = reader.GetString(i);
            else if (string.Equals(colName, "restaurant_logo", StringComparison.OrdinalIgnoreCase))
                dto.RestaurantLogo = reader.GetString(i);
            else if (string.Equals(colName, "food_gst_rate", StringComparison.OrdinalIgnoreCase))
                dto.FoodGstRate = reader.GetDecimal(i);
            else if (string.Equals(colName, "service_charge_rate", StringComparison.OrdinalIgnoreCase))
                dto.ServiceChargeRate = reader.GetDecimal(i);
            else if (string.Equals(colName, "service_charge_enabled", StringComparison.OrdinalIgnoreCase))
                dto.ServiceChargeEnabled = reader.GetBoolean(i);
            else if (string.Equals(colName, "rounding_mode", StringComparison.OrdinalIgnoreCase))
                dto.RoundingMode = reader.GetString(i);
            else if (string.Equals(colName, "currency", StringComparison.OrdinalIgnoreCase))
                dto.Currency = reader.GetString(i);
            else if (string.Equals(colName, "receipt_header", StringComparison.OrdinalIgnoreCase))
                dto.ReceiptHeader = reader.GetString(i);
            else if (string.Equals(colName, "receipt_footer", StringComparison.OrdinalIgnoreCase))
                dto.ReceiptFooter = reader.GetString(i);
            else if (string.Equals(colName, "selected_qr_id", StringComparison.OrdinalIgnoreCase))
                dto.SelectedQrId = reader.GetString(i);
            else if (string.Equals(colName, "payment_qrs", StringComparison.OrdinalIgnoreCase))
            {
                var rawQrs = reader.GetString(i);
                try
                {
                    using var doc = JsonDocument.Parse(rawQrs);
                    dto.PaymentQrs = doc.RootElement.Clone();
                }
                catch
                {
                    dto.PaymentQrs = rawQrs;
                }
            }
            else if (string.Equals(colName, "show_logo_on_receipt", StringComparison.OrdinalIgnoreCase))
                dto.ShowLogoOnReceipt = reader.GetBoolean(i);
            else if (string.Equals(colName, "show_address_on_receipt", StringComparison.OrdinalIgnoreCase))
                dto.ShowAddressOnReceipt = reader.GetBoolean(i);
            else if (string.Equals(colName, "show_gst_breakdown", StringComparison.OrdinalIgnoreCase))
                dto.ShowGstBreakdown = reader.GetBoolean(i);
            else if (string.Equals(colName, "low_stock_alerts_enabled", StringComparison.OrdinalIgnoreCase))
                dto.LowStockAlertsEnabled = reader.GetBoolean(i);
            else if (string.Equals(colName, "display_theme", StringComparison.OrdinalIgnoreCase))
                dto.DisplayTheme = reader.GetString(i);
            else if (string.Equals(colName, "accent_color", StringComparison.OrdinalIgnoreCase))
                dto.AccentColor = reader.GetString(i);
            else if (string.Equals(colName, "updated_by", StringComparison.OrdinalIgnoreCase))
                dto.UpdatedBy = reader.GetString(i);
            else if (string.Equals(colName, "created_at", StringComparison.OrdinalIgnoreCase))
                dto.CreatedAt = reader.GetDateTime(i);
            else if (string.Equals(colName, "updated_at", StringComparison.OrdinalIgnoreCase))
                dto.UpdatedAt = reader.GetDateTime(i);
        }

        return dto;
    }
}

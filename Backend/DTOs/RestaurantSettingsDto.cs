using System;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace HMS.DTOs;

public class RestaurantSettingsDto
{
    [JsonPropertyName("restaurantId")]
    public string? RestaurantId { get; set; }

    [JsonPropertyName("organizationId")]
    public long? OrganizationId { get; set; }

    [JsonPropertyName("branchId")]
    public long? BranchId { get; set; }

    [JsonPropertyName("isConfigured")]
    public bool IsConfigured { get; set; }

    [JsonPropertyName("restaurantName")]
    public string RestaurantName { get; set; } = string.Empty;

    [JsonPropertyName("tagline")]
    public string? Tagline { get; set; }

    [JsonPropertyName("contactNumber")]
    public string? ContactNumber { get; set; }

    [JsonPropertyName("phone")]
    public string? Phone
    {
        get => ContactNumber;
        set { if (!string.IsNullOrWhiteSpace(value)) ContactNumber = value; }
    }

    [JsonPropertyName("address")]
    public string? Address { get; set; }

    [JsonPropertyName("gstin")]
    public string? Gstin { get; set; }

    [JsonPropertyName("restaurantLogo")]
    public string? RestaurantLogo { get; set; }

    [JsonPropertyName("logo")]
    public string? Logo
    {
        get => RestaurantLogo;
        set { if (!string.IsNullOrWhiteSpace(value)) RestaurantLogo = value; }
    }

    [JsonPropertyName("foodGstRate")]
    public decimal FoodGstRate { get; set; } = 5.00m;

    [JsonPropertyName("taxRate")]
    public decimal TaxRate
    {
        get => FoodGstRate;
        set => FoodGstRate = value;
    }

    [JsonPropertyName("serviceChargeRate")]
    public decimal ServiceChargeRate { get; set; } = 5.00m;

    [JsonPropertyName("serviceChargeEnabled")]
    public bool ServiceChargeEnabled { get; set; } = true;

    [JsonPropertyName("roundingMode")]
    public string RoundingMode { get; set; } = "nearest";

    [JsonPropertyName("currency")]
    public string Currency { get; set; } = "₹";

    [JsonPropertyName("receiptHeader")]
    public string? ReceiptHeader { get; set; }

    [JsonPropertyName("receiptFooter")]
    public string? ReceiptFooter { get; set; } = "Thank you for dining with us. Visit again!";

    [JsonPropertyName("selectedQrId")]
    public string? SelectedQrId { get; set; }

    [JsonPropertyName("paymentQrs")]
    public object? PaymentQrs { get; set; }

    [JsonPropertyName("showLogoOnReceipt")]
    public bool ShowLogoOnReceipt { get; set; } = true;

    [JsonPropertyName("showAddressOnReceipt")]
    public bool ShowAddressOnReceipt { get; set; } = true;

    [JsonPropertyName("showGstBreakdown")]
    public bool ShowGstBreakdown { get; set; } = true;

    [JsonPropertyName("lowStockAlertsEnabled")]
    public bool LowStockAlertsEnabled { get; set; } = true;

    [JsonPropertyName("displayTheme")]
    public string DisplayTheme { get; set; } = "royal-saffron";

    [JsonPropertyName("theme")]
    public string? Theme
    {
        get => DisplayTheme;
        set { if (!string.IsNullOrWhiteSpace(value)) DisplayTheme = value; }
    }

    [JsonPropertyName("accentColor")]
    public string? AccentColor { get; set; }

    [JsonPropertyName("updatedBy")]
    public string? UpdatedBy { get; set; }

    [JsonPropertyName("createdAt")]
    public DateTime? CreatedAt { get; set; }

    [JsonPropertyName("updatedAt")]
    public DateTime? UpdatedAt { get; set; } = DateTime.UtcNow;
}

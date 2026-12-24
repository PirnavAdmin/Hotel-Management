using System;
using System.Text.Json.Serialization;

namespace HMS.DTOs;

public sealed class UpdateRestaurantThemeColorRequest
{
    [JsonPropertyName("accentColor")]
    public string? AccentColor { get; set; }

    [JsonPropertyName("accent_color")]
    public string? AccentColorSnakeCase
    {
        get => null;
        set
        {
            if (string.IsNullOrWhiteSpace(AccentColor) && !string.IsNullOrWhiteSpace(value))
            {
                AccentColor = value;
            }
        }
    }

    [JsonPropertyName("themeColor")]
    public string? ThemeColorAlias
    {
        get => null;
        set
        {
            if (string.IsNullOrWhiteSpace(AccentColor) && !string.IsNullOrWhiteSpace(value))
            {
                AccentColor = value;
            }
        }
    }
}

public sealed class RestaurantThemeColorResponse
{
    [JsonPropertyName("restaurantId")]
    public long RestaurantId { get; set; }

    [JsonPropertyName("accentColor")]
    public string AccentColor { get; set; } = "#f59e0b";

    [JsonPropertyName("createdAt")]
    public DateTime? CreatedAt { get; set; }

    [JsonPropertyName("updatedAt")]
    public DateTime? UpdatedAt { get; set; }

    [JsonPropertyName("updatedBy")]
    public long? UpdatedBy { get; set; }
}

public sealed class RestaurantThemeColorEnvelope
{
    [JsonPropertyName("success")]
    public bool Success { get; set; } = true;

    [JsonPropertyName("message")]
    public string? Message { get; set; }

    [JsonPropertyName("data")]
    public RestaurantThemeColorResponse? Data { get; set; }
}